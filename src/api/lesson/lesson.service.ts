import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { UpdateLessonDto } from './dto/update-lesson.dto';
import { BaseService } from 'src/infrastructure/base/base-service';
import { Lesson } from 'src/core/entity/lesson.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { GoogleCalendarService } from './google-calendar.service';
import { Teacher } from 'src/core/entity/teacher.entity';
import { Student } from 'src/core/entity/student.entity';
import { LessonStatus, Rating } from 'src/common/enum/index.enum';
import type { LessonRepository } from 'src/core/repository/lesson.repository';
import type { TeacherRepository } from 'src/core/repository/teacher.repository';
import type { StudentRepository } from 'src/core/repository/student.repository';
import { LessonComplete } from './dto/lesson-complete.dto';
import { successRes } from 'src/infrastructure/response/success.response';
import { LessonHistory } from 'src/core/entity/lessonHistory.entity';
import type { LessonHistoryRepository } from 'src/core/repository/lessonHistory.repository';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

@Injectable()
export class LessonService extends BaseService<
  CreateLessonDto,
  UpdateLessonDto,
  Lesson
> {
  constructor(
    @InjectRepository(Lesson)
    private readonly lessonRepo: LessonRepository,

    @InjectRepository(Teacher)
    private readonly teacherRepo: TeacherRepository,

    @InjectRepository(Student)
    private readonly studentRepo: StudentRepository,

    private readonly calendarService: GoogleCalendarService,

    @InjectRepository(LessonHistory)
    private readonly lessonHistoryRepo: LessonHistoryRepository,
  ) {
    super(lessonRepo);
  }

  async createLesson(dto: CreateLessonDto, teacherId: string): Promise<Lesson> {
    const startTime = dayjs
      .tz(dto.startTime.replace('Z', ''), 'Asia/Tashkent')
      .toDate();

    const endTime = dayjs
      .tz(dto.endTime.replace('Z', ''), 'Asia/Tashkent')
      .toDate();

    const now = new Date();

    if (startTime >= endTime) {
      throw new BadRequestException(
        'End time must be later than start time',
      );
    }

    if (startTime < now) {
      throw new BadRequestException(
        'You cannot schedule a lesson in the past',
      );
    }

    const teacher = await this.teacherRepo.findOne({
      where: { id: teacherId },
    });

    if (!teacher) {
      throw new NotFoundException('Teacher not found');
    }

    if (!teacher.googleAccessToken || !teacher.googleRefreshToken) {
      throw new BadRequestException(
        'Google Calendar must be connected',
      );
    }

    const conflictingLesson = await this.lessonRepo.findOne({
      where: {
        teacherId,
        startTime,
      },
    });

    if (conflictingLesson) {
      throw new BadRequestException(
        'You already have another lesson at this time',
      );
    }

    try {
      const calendar = this.calendarService.getClient(teacher);

      const event = await calendar.events.insert({
        calendarId: 'primary',
        conferenceDataVersion: 1,
        requestBody: {
          summary: `Lesson: ${dto.name}`,
          description: 'Google Meet link for the lesson',
          start: {
            dateTime: startTime.toISOString(),
            timeZone: 'Asia/Tashkent',
          },
          end: {
            dateTime: endTime.toISOString(),
            timeZone: 'Asia/Tashkent',
          },
          conferenceData: {
            createRequest: {
              requestId: `lesson-${Date.now()}`,
              conferenceSolutionKey: { type: 'hangoutsMeet' },
            },
          },
        },
      });

      const lesson = this.lessonRepo.create({
        name: dto.name,
        startTime,
        endTime,
        price: dto.price,
        status: dto.status ?? LessonStatus.AVAILABLE,
        isPaid: dto.isPaid ?? false,
        teacherId,
        googleMeetUrl: event.data.hangoutLink ?? undefined,
        googleEventId: event.data.id ?? undefined,
      });

      return await this.lessonRepo.save(lesson);
    } catch (error: any) {
      throw new BadRequestException(`Error occurred: ${error.message}`);
    }
  }

  async lessonComplete(
    teacherId: string,
    dto: LessonComplete,
    lessonId: string,
  ) {
    const lesson = await this.lessonRepo.findOne({
      where: { id: lessonId },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }

    if (lesson.teacherId !== teacherId) {
      throw new ForbiddenException(
        'You can only complete your own lessons',
      );
    }

    if (lesson.status === LessonStatus.COMPLETED) {
      throw new BadRequestException('Lesson is already completed');
    }

    return await this.lessonRepo.manager.transaction(async (manager) => {
      const lessonHistory = await manager.save(LessonHistory, {
        lessonId,
        star: dto.star || Rating.FIVE,
        feedback: dto.feedback || 'No feedback provided',
        teacherId: lesson.teacherId,
        studentId: lesson.studentId,
      });

      await manager.delete(Lesson, lessonId);

      return successRes({
        message: 'Lesson completed and moved to history',
        lessonHistory,
      });
    });
  }

  async bookLesson(lessonId: string, studentId: string): Promise<Lesson> {
    const lesson = await this.lessonRepo.findOne({
      where: { id: lessonId },
      relations: ['teacher'],
    });

    if (!lesson) {
      throw new NotFoundException(`Lesson with ID ${lessonId} not found`);
    }

    if (lesson.status !== LessonStatus.AVAILABLE) {
      throw new BadRequestException(
        'Lesson is not available for booking',
      );
    }

    if (lesson.studentId) {
      throw new BadRequestException('Lesson is already booked');
    }

    const student = await this.studentRepo.findOne({
      where: { id: studentId },
    });

    if (!student) {
      throw new NotFoundException(
        `Student with ID ${studentId} not found`,
      );
    }

    const conflictingLesson = await this.lessonRepo.findOne({
      where: {
        studentId,
        startTime: lesson.startTime,
      },
    });

    if (conflictingLesson) {
      throw new BadRequestException(
        'You already have a lesson at this time',
      );
    }

    try {
      if (lesson.googleEventId && lesson.teacher) {
        const calendar = this.calendarService.getClient(lesson.teacher);

        await calendar.events.patch({
          calendarId: 'primary',
          eventId: lesson.googleEventId,
          requestBody: {
            description: `Lesson booked by: ${student.firstName || ''} ${student.lastName || ''}`,
          },
        });
      }

      lesson.studentId = studentId;
      lesson.student = student;
      lesson.status = LessonStatus.BOOKED;
      lesson.bookedAt = new Date();

      return await this.lessonRepo.save(lesson);
    } catch (error: any) {
      throw new BadRequestException(
        `Failed to book lesson: ${error.message}`,
      );
    }
  }

  async updateLesson(id: string, dto: UpdateLessonDto): Promise<Lesson> {
    const lesson = await this.lessonRepo.findOne({
      where: { id },
      relations: ['teacher', 'student'],
    });

    if (!lesson) {
      throw new NotFoundException(`Lesson not found (ID: ${id})`);
    }

    if (dto.startTime || dto.endTime) {
      const startTime = dto.startTime
        ? dayjs.tz(dto.startTime.replace('Z', ''), 'Asia/Tashkent').toDate()
        : lesson.startTime;

      const endTime = dto.endTime
        ? dayjs.tz(dto.endTime.replace('Z', ''), 'Asia/Tashkent').toDate()
        : lesson.endTime;

      if (startTime >= endTime) {
        throw new BadRequestException(
          'End time must be later than start time',
        );
      }

      if (lesson.googleEventId && lesson.teacher) {
        try {
          const calendar = this.calendarService.getClient(lesson.teacher);

          await calendar.events.patch({
            calendarId: 'primary',
            eventId: lesson.googleEventId,
            requestBody: {
              start: {
                dateTime: startTime.toISOString(),
                timeZone: 'Asia/Tashkent',
              },
              end: {
                dateTime: endTime.toISOString(),
                timeZone: 'Asia/Tashkent',
              },
            },
          });
        } catch (error: any) {
          throw new BadRequestException(
            `Failed to update Google Calendar event: ${error.message}`,
          );
        }
      }

      lesson.startTime = startTime;
      lesson.endTime = endTime;
    }

    if (dto.name) lesson.name = dto.name;
    if (dto.status) lesson.status = dto.status;
    if (dto.price !== undefined) lesson.price = dto.price;
    if (dto.isPaid !== undefined) lesson.isPaid = dto.isPaid;

    return await this.lessonRepo.save(lesson);
  }

  async deleteLesson(id: string): Promise<void> {
    const lesson = await this.lessonRepo.findOne({
      where: { id },
      relations: ['teacher'],
    });

    if (!lesson) {
      throw new NotFoundException(`Lesson with ID ${id} not found`);
    }

    if (lesson.googleEventId && lesson.teacher) {
      try {
        const calendar = this.calendarService.getClient(lesson.teacher);
        await calendar.events.delete({
          calendarId: 'primary',
          eventId: lesson.googleEventId,
        });
      } catch (error: any) {
        console.error(
          'Failed to delete Google Calendar event:',
          error.message,
        );
      }
    }

    await this.lessonRepo.remove(lesson);
  }

  async getAvailableLessons(): Promise<Lesson[]> {
    return this.lessonRepo.find({
      where: { status: LessonStatus.AVAILABLE },
      relations: ['teacher'],
      order: { startTime: 'ASC' },
    });
  }

  async getMyLessons(studentId: string): Promise<Lesson[]> {
    return this.lessonRepo.find({
      where: { studentId },
      relations: ['teacher'],
      order: { startTime: 'ASC' },
    });
  }

  async getTeacherLessons(teacherId: string): Promise<Lesson[]> {
    return this.lessonRepo.find({
      where: { teacherId },
      relations: ['student'],
      order: { startTime: 'ASC' },
    });
  }
}
