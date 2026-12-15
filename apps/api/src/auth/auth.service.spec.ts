import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let service: AuthService;
  const prismaMock = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };
  const jwtMock = {
    signAsync: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('normalizes email and hashes password on register', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockImplementation(
      async ({ data }: { data: { name: string; email: string; password: string } }) => ({
        id: 'user-1',
        name: data.name,
        email: data.email,
        role: 'CUSTOMER',
      }),
    );

    const result = await service.register({
      name: '  Alice  ',
      email: '  Alice@Example.COM ',
      password: 'Password123!',
    });

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'alice@example.com' },
    });
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Alice',
          email: 'alice@example.com',
          password: expect.stringMatching(/^[0-9a-f]{32}:[0-9a-f]{128}$/),
        }),
      }),
    );
    expect(result.user.email).toBe('alice@example.com');
  });

  it('throws ConflictException when email already exists', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      service.register({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('verifies scrypt password and signs JWT on login', async () => {
    let savedHash = '';
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    prismaMock.user.create.mockImplementation(
      async ({ data }: { data: { password: string; name: string; email: string } }) => {
        savedHash = data.password;
        return { id: 'user-1', name: data.name, email: data.email, role: 'CUSTOMER' };
      },
    );

    await service.register({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
    });

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 'user-1',
      email: 'alice@example.com',
      role: 'CUSTOMER',
      password: savedHash,
    });
    jwtMock.signAsync.mockResolvedValue('signed-jwt');

    const loginResult = await service.login({
      email: 'ALICE@example.com',
      password: 'Password123!',
    });

    expect(loginResult.accessToken).toBe('signed-jwt');
    expect(jwtMock.signAsync).toHaveBeenCalledWith({
      sub: 'user-1',
      email: 'alice@example.com',
      role: 'CUSTOMER',
    });
  });

  it('throws UnauthorizedException for invalid password', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'alice@example.com',
      role: 'CUSTOMER',
      password: '00'.repeat(16) + ':' + '00'.repeat(64),
    });

    await expect(
      service.login({
        email: 'alice@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
