import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Telegraf } from 'telegraf';
import { Student } from '../../core/entity/student.entity';
import { Lesson } from '../../core/entity/lesson.entity';
import { config } from 'src/config';

@Injectable()
export class NotificationService implements OnModuleInit {
  private bot: Telegraf;
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectRepository(Lesson)
    private readonly lessonRepo: Repository<Lesson>,
  ) {}

  async onModuleInit() {
    try {
      if (!config.TELEGRAM_BOT_TOKEN) {
        throw new Error(
          'TELEGRAM_BOT_TOKEN not found! Please check your .env file.',
        );
      }

      this.bot = new Telegraf(config.TELEGRAM_BOT_TOKEN);
      this.logger.log('🤖 Telegram bot successfully initialized');
    } catch (error) {
      this.logger.error(
        '🚨 Telegram bot initialization failed:',
        error.message,
      );
    }
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleLessonReminders() {
    const now = new Date();
    const startWindow = new Date(now.getTime() - 5 * 60_000);
    const endWindow = new Date(now.getTime() + 25 * 60_000);

    this.logger.log('══════════════════════════════════════════');
    this.logger.log(`⏰ Current server time: ${now.toString()}`);
    this.logger.log(
      `🔎 Checking lessons between ${startWindow.getHours()}:${startWindow.getMinutes()} and ${endWindow.getHours()}:${endWindow.getMinutes()}`,
    );

    try {
      const upcomingLessons = await this.lessonRepo.find({
        where: {
          startTime: Between(startWindow, endWindow),
        },
        relations: ['student'],
      });

      this.logger.log(
        `📊 Lessons found in time window: ${upcomingLessons.length}`,
      );

      if (upcomingLessons.length === 0) {
        this.logger.warn(
          '⚠️ No lessons found in this window. Checking next 2 hours...',
        );

        const next2Hours = new Date(now.getTime() + 120 * 60_000);
        const allUpcoming = await this.lessonRepo.find({
          where: {
            startTime: Between(now, next2Hours),
          },
          order: { startTime: 'ASC' },
          take: 3,
        });

        if (allUpcoming.length > 0) {
          this.logger.log('💡 Upcoming lessons in the next 2 hours:');
          allUpcoming.forEach((lesson) => {
            this.logger.log(
              `   📚 "${lesson.name}" | ⏰ ${lesson.startTime} | 🕒 ${new Date(
                lesson.startTime,
              ).toString()}`,
            );
          });
        } else {
          this.logger.error(
            '❌ No lessons found in the next 2 hours! Please create new lessons.',
          );
        }
      }

      for (const lesson of upcomingLessons) {
        const student = lesson.student;

        if (!student) {
          this.logger.warn(
            `⚠️ Lesson ID ${lesson.id} has no assigned student.`,
          );
          continue;
        }

        await this.sendTelegramReminder(student, lesson);
      }
    } catch (error) {
      this.logger.error(
        '🚨 Error while searching for lessons:',
        error.message,
      );
    }

    this.logger.log('══════════════════════════════════════════');
  }

  private async sendTelegramReminder(student: Student, lesson: Lesson) {
    if (!student.tgId) {
      this.logger.warn(
        `⚠️ Student (ID: ${student.id}) does not have a Telegram ID.`,
      );
      return;
    }

    const dateObj = new Date(lesson.startTime);
    const timeString = dateObj.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Tashkent',
    });

    const message =
      `⏰ *Lesson Reminder!*\n\n` +
      `📚 *Subject:* ${lesson.name || 'Lesson'}\n` +
      `🕒 *Time:* ${timeString}\n` +
      `📍 *Meeting Link:* ${lesson.googleMeetUrl || 'Online'}\n\n` +
      `✨ Please join the lesson on time. Good luck! 🍀`;

    try {
      if (!this.bot) {
        this.logger.error('🤖 Telegram bot is not initialized.');
        return;
      }

      await this.bot.telegram.sendMessage(student.tgId, message, {
        parse_mode: 'Markdown',
      });

      this.logger.log(
        `✅ Reminder sent to Student ID: ${student.id} (TG: ${student.tgId})`,
      );
    } catch (error) {
      this.logger.error(
        `❌ Failed to send Telegram message (TG ID: ${student.tgId}): ${error.message}`,
      );
    }
  }
}
