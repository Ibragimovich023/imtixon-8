import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Telegraf, Context, Markup } from 'telegraf';
import { Student } from 'src/core/entity/student.entity';
import { Roles } from 'src/common/enum/index.enum';
import { config } from 'src/config';
import { BaseService } from 'src/infrastructure/base/base-service';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import type { StudentRepository } from 'src/core/repository/student.repository';

interface SessionData {
  step:
    | 'WAITING_FIRST_NAME'
    | 'WAITING_LAST_NAME'
    | 'WAITING_PHONE'
    | 'COMPLETED';
  firstName?: string;
  lastName?: string;
}

@Injectable()
export class StudentService extends BaseService<
  CreateStudentDto,
  UpdateStudentDto,
  Student
> {
  private bot: Telegraf<Context>;
  private sessions: Map<number, SessionData> = new Map();
  private readonly logger = new Logger(StudentService.name);

  constructor(
    @InjectRepository(Student)
    private readonly studentRepo: StudentRepository,
  ) {
    super(studentRepo);
    this.bot = new Telegraf(config.TELEGRAM_BOT_TOKEN);
    this.initializeBot();
  }

  private assertFrom(
    ctx: Context,
  ): asserts ctx is Context & { from: NonNullable<Context['from']> } {
    if (!ctx.from) {
      throw new Error('User data not found');
    }
  }

  private initializeBot() {
    this.bot.start(async (ctx) => {
      try {
        this.assertFrom(ctx);

        const tgId = ctx.from.id.toString();

        const existingStudent = await this.studentRepo.findOne({
          where: { tgId },
        });

        if (existingStudent) {
          await ctx.reply(
            `You are already registered!\n\n` +
              `👤 First name: ${existingStudent.firstName}\n` +
              `👤 Last name: ${existingStudent.lastName}\n` +
              `📱 Phone: ${existingStudent.phoneNumber}`,
          );
          return;
        }

        this.sessions.set(ctx.from.id, { step: 'WAITING_FIRST_NAME' });

        await ctx.reply(
          '👋 Welcome to the learning platform!\n\n' +
            '📝 To register, please provide the following information.\n\n' +
            '👤 Enter your first name:',
        );
      } catch (error) {
        this.logger.error('Start command error:', error);
        await ctx.reply('An error occurred. Please try again.');
      }
    });

    this.bot.on('text', async (ctx) => {
      try {
        this.assertFrom(ctx);

        const session = this.sessions.get(ctx.from.id);
        if (!session) {
          await ctx.reply('To register, please send the /start command.');
          return;
        }

        await this.handleRegistrationStep(ctx, session);
      } catch (error) {
        this.logger.error('Text handler error:', error);
        await ctx.reply('An error occurred. Please try again.');
      }
    });

    this.bot.on('contact', async (ctx) => {
      try {
        this.assertFrom(ctx);

        const session = this.sessions.get(ctx.from.id);
        if (!session || session.step !== 'WAITING_PHONE') {
          await ctx.reply('Please send the /start command first.');
          return;
        }

        if (!ctx.message || !('contact' in ctx.message)) {
          await ctx.reply('Phone number not found.');
          return;
        }

        const phoneNumber = ctx.message.contact.phone_number;
        await this.completeRegistration(ctx, session, phoneNumber);
      } catch (error) {
        this.logger.error('Contact handler error:', error);
        await ctx.reply('An error occurred. Please try again.');
      }
    });

    this.bot.catch((err, ctx) => {
      this.logger.error(`Bot error for ${ctx.from?.id}:`, err);
      ctx.reply('An error occurred. Please try again.');
    });

    this.bot.launch().then(() => {
      this.logger.log('Student registration bot started successfully');
    });

    process.once('SIGINT', () => this.bot.stop('SIGINT'));
    process.once('SIGTERM', () => this.bot.stop('SIGTERM'));
  }

  private async handleRegistrationStep(ctx: Context, session: SessionData) {
    const text = (ctx.message as any).text?.trim();
    if (!text) {
      await ctx.reply('Please enter text.');
      return;
    }

    switch (session.step) {
      case 'WAITING_FIRST_NAME':
        if (text.length < 2 || text.length > 50) {
          await ctx.reply(
            'First name must be between 2 and 50 characters. Please try again:',
          );
          return;
        }
        session.firstName = text;
        session.step = 'WAITING_LAST_NAME';
        this.sessions.set(ctx.from!.id, session);
        await ctx.reply(
          '✅ First name accepted!\n\n👤 Enter your last name:',
        );
        break;

      case 'WAITING_LAST_NAME':
        if (text.length < 2 || text.length > 50) {
          await ctx.reply(
            'Last name must be between 2 and 50 characters. Please try again:',
          );
          return;
        }
        session.lastName = text;
        session.step = 'WAITING_PHONE';
        this.sessions.set(ctx.from!.id, session);
        await ctx.reply(
          '✅ Last name accepted!\n\n' +
            '📱 Now send your phone number.\n\n' +
            'Press the button below or enter it in +998XXXXXXXXX format:',
          Markup.keyboard([
            Markup.button.contactRequest('📱 Share phone number'),
          ]).resize(),
        );
        break;

      case 'WAITING_PHONE':
        let phoneNumber = text.replace(/[\s\-\(\)]/g, '');
        if (!phoneNumber.startsWith('+')) phoneNumber = '+' + phoneNumber;
        const phoneRegex = /^\+?998[0-9]{9}$/;

        if (!phoneRegex.test(phoneNumber)) {
          await ctx.reply(
            '❌ Invalid phone number format!\n\n' +
              'Please enter in +998XXXXXXXXX format or use the button below.',
            Markup.keyboard([
              Markup.button.contactRequest('📱 Share phone number'),
            ]).resize(),
          );
          return;
        }

        await this.completeRegistration(ctx, session, phoneNumber);
        break;
    }
  }

  private async completeRegistration(
    ctx: Context,
    session: SessionData,
    phoneNumber: string,
  ) {
    try {
      this.assertFrom(ctx);

      const existingPhone = await this.studentRepo.findOne({
        where: { phoneNumber },
      });
      if (existingPhone) {
        await ctx.reply(
          '❌ This phone number is already registered!\n\n' +
            'Please use another number or contact the administrator.',
          Markup.removeKeyboard(),
        );
        return;
      }

      const student = this.studentRepo.create({
        firstName: session.firstName,
        lastName: session.lastName,
        phoneNumber,
        tgId: ctx.from.id.toString(),
        tgUsername: ctx.from.username,
        role: Roles.STUDENT,
        isBlocked: false,
      });

      await this.studentRepo.save(student);

      this.sessions.delete(ctx.from.id);

      await ctx.reply(
        '✅ Registration completed successfully!\n\n' +
          '📋 Your details:\n' +
          `👤 First name: ${student.firstName}\n` +
          `👤 Last name: ${student.lastName}\n` +
          `📱 Phone: ${student.phoneNumber}\n` +
          `🆔 Telegram: @${student.tgUsername || 'no username'}\n\n` +
          '🎓 You can now view lessons and make bookings!',
        Markup.removeKeyboard(),
      );

      this.logger.log(
        `New student registered: ${student.id} - ${student.firstName} ${student.lastName}`,
      );
    } catch (error) {
      this.logger.error('Error completing registration:', error);
      await ctx.reply(
        '❌ An error occurred. Please try again.\n\nIf the problem persists, contact the administrator.',
        Markup.removeKeyboard(),
      );
    }
  }

  async onModuleDestroy() {
    await this.bot.stop();
    this.logger.log('Student registration bot stopped');
  }
}
