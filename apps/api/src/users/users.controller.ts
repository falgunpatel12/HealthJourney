
import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Request,
  ForbiddenException,
  Param,
} from '@nestjs/common';

import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll(
    @Request() req: { user: { role: string } },
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only admins can view all customers',
      );
    }

    return this.usersService.findAll();
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Request() req: { user: { role: string } },
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new ForbiddenException(
        'Only admins can view customer details',
      );
    }

    return this.usersService.findOne(id);
  }

  @Post()
  create(
    @Body()
    body: {
      name: string;
      email: string;
      password: string;
    },
  ) {
    return this.usersService.create(body);
  }
}
