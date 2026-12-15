
import { Injectable, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BrandsService {
  constructor(private prisma: PrismaService) {}

  async create(data: {
    name: string;
    slug: string;
    description?: string;
  }) {
    const existingBrand = await this.prisma.brand.findUnique({
      where: { slug: data.slug },
    });

    if (existingBrand) {
      throw new ConflictException('Brand slug already exists');
    }

    return this.prisma.brand.create({
      data: {
        name: data.name,
        slug: data.slug,
        description: data.description,
      },
    });
  }

  async findAll() {
    return this.prisma.brand.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
