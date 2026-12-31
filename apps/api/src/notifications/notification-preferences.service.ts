import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';

const PREFERENCES_PUBLIC_SELECT = {
  id: true,
  pushEnabled: true,
  inAppEnabled: true,
  activityReminders: true,
  adaptiveSuggestions: true,
  streakMilestones: true,
  weeklySummaries: true,
  coachFollowups: true,
  quietHoursStart: true,
  quietHoursEnd: true,
  timezone: true,
  createdAt: true,
  updatedAt: true,
} as const;

function assertValidTimezone(timezone: string): string {
  const trimmed = timezone.trim();
  if (!trimmed) {
    throw new BadRequestException('timezone cannot be empty');
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return trimmed;
  } catch {
    throw new BadRequestException(`Invalid IANA timezone: ${trimmed}`);
  }
}

@Injectable()
export class NotificationPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getPreferences(userId: string) {
    try {
      return await this.prisma.notificationPreference.upsert({
        where: { userId },
        create: { userId },
        update: {},
        select: PREFERENCES_PUBLIC_SELECT,
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === 'P2002'
      ) {
        return this.prisma.notificationPreference.findUniqueOrThrow({
          where: { userId },
          select: PREFERENCES_PUBLIC_SELECT,
        });
      }
      throw error;
    }
  }

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    const validatedTimezone =
      dto.timezone !== undefined ? assertValidTimezone(dto.timezone) : undefined;

    const updateData = {
      ...(dto.pushEnabled !== undefined ? { pushEnabled: dto.pushEnabled } : {}),
      ...(dto.inAppEnabled !== undefined
        ? { inAppEnabled: dto.inAppEnabled }
        : {}),
      ...(dto.activityReminders !== undefined
        ? { activityReminders: dto.activityReminders }
        : {}),
      ...(dto.adaptiveSuggestions !== undefined
        ? { adaptiveSuggestions: dto.adaptiveSuggestions }
        : {}),
      ...(dto.streakMilestones !== undefined
        ? { streakMilestones: dto.streakMilestones }
        : {}),
      ...(dto.weeklySummaries !== undefined
        ? { weeklySummaries: dto.weeklySummaries }
        : {}),
      ...(dto.coachFollowups !== undefined
        ? { coachFollowups: dto.coachFollowups }
        : {}),
      ...(dto.quietHoursStart !== undefined
        ? { quietHoursStart: dto.quietHoursStart }
        : {}),
      ...(dto.quietHoursEnd !== undefined
        ? { quietHoursEnd: dto.quietHoursEnd }
        : {}),
      ...(validatedTimezone !== undefined
        ? { timezone: validatedTimezone }
        : {}),
    };

    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        ...updateData,
      },
      update: updateData,
      select: PREFERENCES_PUBLIC_SELECT,
    });
  }
}
