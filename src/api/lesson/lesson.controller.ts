import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Patch,
  Delete,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { LessonService } from './lesson.service';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { UpdateLessonDto } from './dto/update-lesson.dto';
import type { IToken } from 'src/infrastructure/token/interface';
import { CurrentUser } from 'src/common/decorator/current-user.decorator';
import { RolesGuard } from 'src/common/guard/role.guard';
import { AuthGuard } from 'src/common/guard/auth.guard';
import { AccessRoles } from 'src/common/decorator/roles.decorator';
import { LessonStatus, Rating, Roles } from 'src/common/enum/index.enum';
import { LessonComplete } from './dto/lesson-complete.dto';

@ApiTags('Lessons')
@ApiBearerAuth()
@Controller('lessons')
export class LessonController {
  constructor(private readonly lessonService: LessonService) {}

  @Get()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles()
  @ApiResponse({
    status: 200,
    description: 'List of available lessons',
  })
  findAll() {
    return this.lessonService.findAll();
  }

  @Get('for-teacher')
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.TEACHER)
  @ApiResponse({
    status: 200,
    description: 'List of lessons created by the teacher',
  })
  findAllForTeacher(@CurrentUser() user: IToken) {
    return this.lessonService.findAll({ where: { teacherId: user.id } });
  }

  @Post()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.TEACHER)
  @ApiOperation({
    summary: 'Create a new lesson (Teacher)',
    description:
      'Teacher creates an available lesson slot. Google Meet link is generated automatically. Student can book this lesson later.',
  })
  @ApiResponse({
    status: 201,
    description: 'Lesson successfully created',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid data or Google Calendar is not connected',
  })
  create(
    @Body() createLessonDto: CreateLessonDto,
    @CurrentUser() user: IToken,
  ) {
    return this.lessonService.createLesson(createLessonDto, user.id);
  }

  @Patch('lesson-complete/:id')
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.TEACHER)
  @ApiOperation({
    summary: 'Complete a lesson',
    description: 'Marks a lesson as completed and moves it to lesson history',
  })
  @ApiParam({
    name: 'id',
    type: String,
    description: 'Lesson ID',
    example: '56efa278-5d5d-40e5-b15b-649f0cc7408c',
  })
  @ApiBody({
    type: LessonComplete,
    description: 'Lesson completion data',
    examples: {
      withFeedback: {
        summary: 'Complete with feedback',
        value: {
          status: 'COMPLETED',
          star: 'FIVE',
          feedback: 'Great lesson, student showed excellent progress',
        },
      },
      withoutFeedback: {
        summary: 'Complete without feedback',
        value: {
          status: 'COMPLETED',
          star: 'FOUR',
        },
      },
    },
  })
  lessonComplete(
    @CurrentUser() teacher: IToken,
    @Body() dto: LessonComplete,
    @Param('id', ParseUUIDPipe) lessonId: string,
  ) {
    return this.lessonService.lessonComplete(teacher.id, dto, lessonId);
  }

  @Get('available')
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.STUDENT, Roles.TEACHER)
  @ApiOperation({
    summary: 'View all available lessons',
    description: 'List of all lessons that students can book',
  })
  @ApiResponse({
    status: 200,
    description: 'Available lessons list',
  })
  getAvailableLessons() {
    return this.lessonService.getAvailableLessons();
  }

  @Get('my-lessons')
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.TEACHER)
  @ApiOperation({
    summary: 'My lessons (Student)',
    description: 'Student can view all lessons they have booked',
  })
  @ApiResponse({
    status: 200,
    description: 'Student lesson list',
  })
  getMyLessons(@CurrentUser() user: IToken) {
    return this.lessonService.getMyLessons(user.id);
  }

  @Post(':id/book')
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.STUDENT)
  @ApiOperation({
    summary: 'Book a lesson (Student)',
    description: 'Student books an available lesson',
  })
  @ApiResponse({
    status: 200,
    description: 'Lesson successfully booked',
  })
  @ApiResponse({
    status: 400,
    description: 'Lesson is already booked or not available',
  })
  @ApiResponse({
    status: 404,
    description: 'Lesson not found',
  })
  bookLesson(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IToken,
  ) {
    return this.lessonService.bookLesson(id, user.id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update a lesson',
    description: 'Update lesson details (time, price, etc.)',
  })
  @ApiResponse({
    status: 200,
    description: 'Lesson successfully updated',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateLessonDto: UpdateLessonDto,
  ) {
    return this.lessonService.updateLesson(id, updateLessonDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a lesson',
    description: 'Deletes the lesson from the database and Google Calendar',
  })
  @ApiResponse({
    status: 200,
    description: 'Lesson successfully deleted',
  })
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.lessonService.deleteLesson(id);
  }
}
