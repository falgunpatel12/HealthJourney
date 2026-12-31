import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { RegisterDeviceTokenDto } from './dto/register-device-token.dto';

const DEVICE_PUBLIC_SELECT = {
  id: true,
  platform: true,
  deviceName: true,
  isActive: true,
  lastSeenAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class DeviceTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async registerDevice(userId: string, dto: RegisterDeviceTokenDto) {
    const normalizedToken = dto.token.trim();
    const now = new Date();

    return this.prisma.deviceToken.upsert({
      where: { token: normalizedToken },
      create: {
        userId,
        token: normalizedToken,
        platform: dto.platform,
        deviceName: dto.deviceName?.trim() || null,
        isActive: true,
        lastSeenAt: now,
      },
      update: {
        userId,
        platform: dto.platform,
        deviceName: dto.deviceName?.trim() || null,
        isActive: true,
        lastSeenAt: now,
      },
      select: DEVICE_PUBLIC_SELECT,
    });
  }

  async deactivateDevice(deviceId: string, userId: string) {
    const existing = await this.prisma.deviceToken.findFirst({
      where: { id: deviceId, userId },
      select: { id: true, isActive: true },
    });

    if (!existing) {
      throw new NotFoundException('Device token not found');
    }

    if (!existing.isActive) {
      return this.prisma.deviceToken.findUnique({
        where: { id: deviceId },
        select: DEVICE_PUBLIC_SELECT,
      });
    }

    return this.prisma.deviceToken.update({
      where: { id: deviceId },
      data: { isActive: false },
      select: DEVICE_PUBLIC_SELECT,
    });
  }
}
