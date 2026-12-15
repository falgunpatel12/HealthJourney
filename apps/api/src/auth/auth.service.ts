
import {
  Injectable,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'crypto';
import { promisify } from 'util';

const scrypt = promisify(scryptCallback);

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async register(data: {
    name: string;
    email: string;
    password: string;
  }) {
    const email = data.email.trim().toLowerCase();
    const name = data.name.trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const salt = randomBytes(16).toString('hex');
    const derivedKey = (await scrypt(data.password, salt, 64)) as Buffer;
    const hashedPassword = `${salt}:${derivedKey.toString('hex')}`;

    const user = await this.prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    return {
      message: 'Registration successful',
      user,
    };
  }

  async login(data: { email: string; password: string }) {
    const email = data.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const [salt, storedHash] = user.password.split(':');
    if (!salt || !storedHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const derivedKey = (await scrypt(data.password, salt, 64)) as Buffer;
    const storedBuffer = Buffer.from(storedHash, 'hex');

    if (
      storedBuffer.length !== derivedKey.length ||
      !timingSafeEqual(storedBuffer, derivedKey)
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      message: 'Login successful',
      accessToken,
    };
  }
}
