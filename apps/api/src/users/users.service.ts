
import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { randomBytes, scrypt as scryptCallback } from 'crypto';
import { promisify } from 'util';

const scrypt = promisify(scryptCallback);

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });
  }

  async findOne(id: string) {
    const customer = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,

        assessments: {
          include: {
            brand: {
              select: {
                name: true,
                slug: true,
              },
            },
          },
          orderBy: {
            submittedAt: 'desc',
          },
        },

        carePlans: {
          include: {
            brand: {
              select: {
                name: true,
                slug: true,
              },
            },
            routineTasks: {
              include: {
                completions: true,
              },
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return customer;
  }

  async create(data: {
    name: string;
    email: string;
    password: string;
  }) {
    const salt = randomBytes(16).toString('hex');
    const derivedKey = (await scrypt(
      data.password,
      salt,
      64,
    )) as Buffer;

    const hashedPassword = `${salt}:${derivedKey.toString('hex')}`;

    return this.prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        password: hashedPassword,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });
  }
}
