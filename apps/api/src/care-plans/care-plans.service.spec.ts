import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CarePlansService } from './care-plans.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CarePlansService', () => {
  let service: CarePlansService;
  const prismaMock = {
    user: { findUnique: jest.fn() },
    brand: { findFirst: jest.fn() },
    carePlan: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarePlansService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<CarePlansService>(CarePlansService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('throws ForbiddenException when assigning care plan to non-customer', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'admin-1',
      role: 'ADMIN',
    });

    await expect(
      service.create({
        userId: 'admin-1',
        brandId: 'brand-1',
        title: 'Plan',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when brand is inactive or missing', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'cust-1',
      role: 'CUSTOMER',
    });
    prismaMock.brand.findFirst.mockResolvedValue(null);

    await expect(
      service.create({
        userId: 'cust-1',
        brandId: 'brand-1',
        title: 'Plan',
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
