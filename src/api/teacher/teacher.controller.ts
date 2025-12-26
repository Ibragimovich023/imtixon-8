import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Res,
  UseGuards,
  ConflictException,
  BadRequestException,
  Patch,
  Param,
  Delete,
  ParseUUIDPipe,
} from '@nestjs/common';
import { TeacherService } from './teacher.service';
import { JwtService } from '@nestjs/jwt';
import type { Response, Request } from 'express';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SendOtpDto } from './dto/send-otp.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateTeacherDto } from './dto/update-teacher.dto';
import { SoftDeleteDto } from './dto/soft-delete.dto';
import { AccessRoles } from 'src/common/decorator/roles.decorator';
import { Roles } from 'src/common/enum/index.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { AuthGuard } from 'src/common/guard/auth.guard';
import { CurrentUser } from 'src/common/decorator/current-user.decorator';
import type { IToken } from 'src/infrastructure/token/interface';
import Redis from 'ioredis';
import { InjectRedis } from '@nestjs-modules/ioredis';
import { generateOtp } from 'src/common/util/otp-generator';
import passport from 'passport';
import { MailerService } from '@nestjs-modules/mailer';

@ApiTags('Teacher - Google OAuth')
@Controller('teacher')
export class TeacherController {
  constructor(
    private teacherService: TeacherService,
    private jwtService: JwtService,
    private readonly mailService: MailerService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  // Google OAuth login
  @Get('google')
  @ApiOperation({ summary: 'Login with Google OAuth' })
  googleLogin(@Req() req, @Res() res) {
    passport.authenticate(
      'google',
      {
        scope: [
          'email',
          'profile',
          'https://www.googleapis.com/auth/calendar',
          'https://www.googleapis.com/auth/calendar.events',
        ],
        accessType: 'offline',
        prompt: 'consent',
      } as passport.AuthenticateOptions,
      (err, user, info) => {
        if (err) {
          return res
            .status(500)
            .json({ error: 'Authentication failed', details: err });
        }
        if (!user) {
          return res.status(401).json({ error: 'No user found', info });
        }

        req.logIn(user, (loginErr) => {
          if (loginErr) {
            return res
              .status(500)
              .json({ error: 'Login failed', details: loginErr });
          }
          return res.redirect('/dashboard'); 
        });
      },
    )(req, res);
  }

  // Send OTP to Google-registered teacher
  @Post('google/send-otp')
  async sendOtp(@Body() body: SendOtpDto) {
    const teacher = await this.teacherService.findByEmail(body.email);
    if (!teacher) throw new BadRequestException('Email not found');

    const phoneCheck = await this.teacherService.findTeacherByPhone(
      body.phoneNumber,
    );
    if (phoneCheck) throw new ConflictException('Phone number already in use');

    const otp = generateOtp();

    await this.redis.set(
      `otp:google:${body.email}`,
      JSON.stringify({
        otp,
        phoneNumber: body.phoneNumber,
        password: body.password,
      }),
      'EX',
      300, // OTP expires in 5 minutes
    );

    await this.mailService.sendMail({
      to: body.email,
      subject: 'Registration verification code',
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee;">
          <h2>Verification Code</h2>
          <p>Your registration code:</p>
          <h1 style="color: #4CAF50;">${otp}</h1>
          <p>This code is valid for 5 minutes.</p>
        </div>
      `,
    });
    return { message: 'OTP has been sent to your email' };
  }

  // Verify OTP
  @Post('google/verify-otp')
  async verifyOtp(@Body() body: VerifyOtpDto) {
    const data = await this.redis.get(`otp:google:${body.email}`);
    if (!data) throw new BadRequestException('OTP has expired');

    const parsed = JSON.parse(data);
    if (parsed.otp !== body.otp) throw new BadRequestException('Invalid OTP');

    const teacher = await this.teacherService.activateTeacher(
      body.email,
      parsed.phoneNumber,
      parsed.password,
    );

    await this.redis.del(`otp:google:${body.email}`);

    return {
      message: 'Registration completed',
      status: 'Pending Admin Approval',
      teacherId: teacher.id,
    };
  }

  // Soft delete teacher (Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN, Roles.ADMIN)
  @Patch('soft-delete/:id')
  softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SoftDeleteDto,
    @CurrentUser() admin: IToken,
  ) {
    return this.teacherService.softDelete(id, dto, admin.id);
  }

  // Get all active teachers (Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN, Roles.ADMIN)
  @Get()
  findAll() {
    return this.teacherService.findAll({
      where: { isActive: true },
      select: {
        cardNumber: true,
        description: true,
        email: true,
        fullName: true,
        phoneNumber: true,
        experience: true,
        hourPrice: true,
        imageUrl: true,
        level: true,
        portfolioLink: true,
        rating: true,
        specification: true,
      },
    });
  }

  // Get all pending teacher applications (Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN, Roles.ADMIN)
  @Get('applications')
  findAllApplications() {
    return this.teacherService.findAll({ where: { isActive: false } });
  }

  // Activate a teacher account (Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN, Roles.ADMIN)
  @Patch('activate/:id')
  teacherActivate(@Param('id', ParseUUIDPipe) id: string) {
    return this.teacherService.updateStatus(id);
  }

  // Get all deleted teachers (Super Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN)
  @Get('deleted')
  findAllDeleted() {
    return this.teacherService.findAll({ where: { isDelete: true } });
  }

  // Restore a deleted teacher (Super Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN)
  @Patch('restore/:id')
  restoreTeacher(@Param('id', ParseUUIDPipe) id: string) {
    return this.teacherService.restoreTeacher(id);
  }

  // Get a teacher by ID (Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN, Roles.ADMIN)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.teacherService.findOneById(id);
  }

  // Hard delete a teacher (Super Admin only)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.SUPER_ADMIN)
  @Delete('hard-delete/:id')
  hardDelete(@Param('id', ParseUUIDPipe) id: string) {
    return this.teacherService.delete(id);
  }

  // Get current teacher profile
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.TEACHER)
  @Get('me')
  getMe(@CurrentUser() user: IToken) {
    return this.teacherService.findOneById(user.id, {
      select: {
        cardNumber: true,
        description: true,
        email: true,
        fullName: true,
        phoneNumber: true,
        experience: true,
        hourPrice: true,
        imageUrl: true,
        level: true,
        portfolioLink: true,
        rating: true,
        specification: true,
      },
    });
  }

  // Update current teacher profile
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.TEACHER)
  @Patch('update')
  update(@CurrentUser() user: IToken, @Body() dto: UpdateTeacherDto) {
    return this.teacherService.updateTeacher(user.id, dto);
  }

  // Change current teacher password
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RolesGuard)
  @AccessRoles(Roles.TEACHER)
  @Patch('changePassword')
  changePassword(@CurrentUser() user: IToken, @Body() dto: ChangePasswordDto) {
    return this.teacherService.changePassword(user.id, dto);
  }
}
