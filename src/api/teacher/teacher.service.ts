import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateTeacherDto } from './dto/update-teacher.dto';
import type { TeacherRepository } from 'src/core/repository/teacher.repository';
import { BaseService } from 'src/infrastructure/base/base-service';
import { Teacher } from 'src/core/entity/teacher.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { CryptoService } from 'src/infrastructure/crypto/crypto.service';
import Redis from 'ioredis';
import { ISuccess } from 'src/infrastructure/pagination/successResponse';
import { successRes } from 'src/infrastructure/response/success.response';
import { ChangePasswordDto } from './dto/change-password.dto';
import { InjectRedis } from '@nestjs-modules/ioredis';

@Injectable()
export class TeacherService extends BaseService<
  CreateTeacherDto,
  UpdateTeacherDto,
  Teacher
> {
  constructor(
    @InjectRepository(Teacher) private readonly teacherRepo: TeacherRepository,
    @InjectRedis() private readonly redis: Redis,
    private readonly crypto: CryptoService,
  ) {
    super(teacherRepo);
  }

  // Create a new teacher entry with incomplete Google OAuth info
  async createIncompleteGoogleTeacher(data: any) {
    let teacher = await this.teacherRepo.findOne({
      where: { email: data.email },
    });

    if (!teacher) {
      // Map fields manually for a new teacher
      teacher = this.teacherRepo.create({
        email: data.email,
        fullName: data.fullName,
        googleId: data.googleId,
        imageUrl: data.imageUrl,
        googleAccessToken: data.accessToken,
        googleRefreshToken: data.refreshToken,
        isComplete: false,
        isActive: false,
      });
    } else {
      // Update existing teacher info
      teacher.googleAccessToken = data.accessToken;
      if (data.refreshToken) {
        teacher.googleRefreshToken = data.refreshToken;
      }
      teacher.imageUrl = data.imageUrl;
      teacher.fullName = data.fullName;
    }

    return await this.teacherRepo.save(teacher);
  }

  // Find teacher by phone number
  async findTeacherByPhone(phoneNumber: string) {
    return await this.teacherRepo.findOne({ where: { phoneNumber } });
  }

  // Save OTP data to Redis
  async saveOtpToRedis(phoneNumber: string, data: any) {
    const key = `otp:google:${phoneNumber}`;
    try {
      await this.redis.set(key, JSON.stringify(data), 'EX', 120);
    } catch (error) {
      throw new InternalServerErrorException('Failed to save to Redis');
    }
  }

  // Get OTP data from Redis
  async getOtpFromRedis(phoneNumber: string) {
    const key = `otp:google:${phoneNumber}`;
    const data = await this.redis.get(key);
    return data ? JSON.parse(data) : null;
  }

  // Delete OTP data from Redis
  async deleteOtpFromRedis(phoneNumber: string) {
    const key = `otp:google:${phoneNumber}`;
    await this.redis.del(key);
  }

  // Find teacher with complete Google OAuth info
  async findCompleteGoogleTeacher(email: string) {
    return await this.teacherRepo.findOne({ where: { email } });
  }

  // Find teacher by email
  async findByEmail(email: string) {
    return await this.teacherRepo.findOne({ where: { email } });
  }

  // Activate teacher account and save phone/password
  async activateTeacher(email: string, phoneNumber: string, password: string) {
    const teacher = await this.teacherRepo.findOne({ where: { email } });

    if (!teacher) throw new NotFoundException('Teacher not found');

    const hashedPassword = await this.crypto.encrypt(password);

    teacher.phoneNumber = phoneNumber;
    teacher.password = hashedPassword;
    teacher.isComplete = true;
    teacher.isActive = false;

    return await this.teacherRepo.save(teacher);
  }

  // Update teacher info
  async updateTeacher(id: string, dto: UpdateTeacherDto): Promise<ISuccess> {
    const { phoneNumber, cardNumber } = dto;

    const teacher = await this.teacherRepo.findOne({ where: { id } });
    if (!teacher) throw new NotFoundException('Teacher not found');

    if (phoneNumber) {
      const existsPhoneNumber = await this.teacherRepo.findOne({
        where: { phoneNumber },
      });
      if (existsPhoneNumber && existsPhoneNumber.id !== id)
        throw new ConflictException('Phone number already exists');
    }

    if (cardNumber) {
      const existsCardNumber = await this.teacherRepo.findOne({
        where: { phoneNumber },
      });
      if (existsCardNumber && existsCardNumber.id !== id)
        throw new ConflictException('Phone number already exists');
    }

    const updatedTeacher = await this.teacherRepo.update(id, dto);

    return successRes(updatedTeacher);
  }

  // Change teacher password
  async changePassword(id: string, dto: ChangePasswordDto): Promise<ISuccess> {
    const { currentPassword, newPassword } = dto;
    const teacher = await this.teacherRepo.findOne({ where: { id } });
    if (!teacher) throw new NotFoundException('Teacher not found');

    const isMatchPassword = await this.crypto.decrypt(
      currentPassword,
      teacher.password,
    );
    if (!isMatchPassword)
      throw new BadRequestException('Current password incorrect');

    const hashedPassword = await this.crypto.encrypt(newPassword);

    teacher.password = hashedPassword;

    await this.teacherRepo.update(id, { password: hashedPassword });

    return successRes({ message: 'Password successfully changed!' });
  }
}
