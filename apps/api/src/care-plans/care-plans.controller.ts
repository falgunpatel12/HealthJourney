
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CarePlansService } from './care-plans.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateCarePlanDto } from './dto/create-care-plan.dto';

@ApiTags('Care Plans')
@ApiBearerAuth()
@Controller('care-plans')
@UseGuards(JwtAuthGuard)
export class CarePlansController {
  constructor(
    private readonly carePlansService: CarePlansService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Assign a personalized care plan (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  create(@Body() body: CreateCarePlanDto) {
    return this.carePlansService.create(body);
  }

  @Get()
  @ApiOperation({ summary: 'List care plans for the signed-in customer' })
  findAll(
    @Request() req: { user: { userId: string } },
  ) {
    return this.carePlansService.findAll(req.user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific care plan owned by the customer' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.carePlansService.findOne(
      id,
      req.user.userId,
    );
  }
}
