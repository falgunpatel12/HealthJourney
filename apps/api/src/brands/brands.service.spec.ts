import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { BrandsService } from './brands.service';
import { PrismaService } from '../prisma/prisma.service';

describe('BrandsService', () => {
  let service: BrandsService;
  const prismaMock = {
    brand: {
      findUnique: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BrandsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<BrandsService>(BrandsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('throws ConflictException when brand slug exists', async () => {
    prismaMock.brand.findUnique.mockResolvedValue({ id: 'b1' });

    await expect(
      service.create({ name: 'Brand A', slug: 'brand-a' }),
    ).rejects.toThrow(ConflictException);
  });
});
