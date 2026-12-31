import {
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AiCarePlanGeneratorService } from './ai-care-plan-generator.service';
import { CarePlanRecommendationsService } from './care-plan-recommendations.service';
import { CarePlansService } from './care-plans.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { CreateCarePlanActivityDto } from './dto/create-care-plan-activity.dto';
import { CreateCarePlanDto } from './dto/create-care-plan.dto';
import { CreateRecommendationsDto } from './dto/create-recommendations.dto';
import { GenerateCarePlanDto } from './dto/generate-care-plan.dto';
import { RegenerateCarePlanDto } from './dto/regenerate-care-plan.dto';
import { UpdateCarePlanDto } from './dto/update-care-plan.dto';

@ApiTags('Care Plans')
@ApiBearerAuth()
@Controller('care-plans')
@UseGuards(JwtAuthGuard)
export class CarePlansController {
  constructor(
    private readonly carePlansService: CarePlansService,
    private readonly aiCarePlanGeneratorService: AiCarePlanGeneratorService,
    private readonly recommendationsService: CarePlanRecommendationsService,
  ) {}

  @Post()
  @ApiOperation({
    summary:
      'Assign a personalized care plan with optional initial tasks in one transaction (admin only)',
  })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  create(@Body() body: CreateCarePlanDto) {
    return this.carePlansService.create(body);
  }

  @Post('generate')
  @ApiOperation({
    summary: 'Generate a personalized AI wellness care plan for the signed-in user',
  })
  generate(
    @Request() req: { user: { userId: string } },
    @Body() body: GenerateCarePlanDto,
  ) {
    return this.aiCarePlanGeneratorService.generate(req.user.userId, body);
  }

  @Post('recommendations')
  @ApiOperation({
    summary:
      'Generate and save assessment- and goal-based wellness recommendations',
  })
  createRecommendations(
    @Request() req: { user: { userId: string } },
    @Body() body: CreateRecommendationsDto,
  ) {
    return this.recommendationsService.generateRecommendations(
      req.user.userId,
      body,
    );
  }

  @Get('recommendations')
  @ApiOperation({
    summary: 'List persisted wellness recommendations for the signed-in user',
  })
  listRecommendations(@Request() req: { user: { userId: string } }) {
    return this.recommendationsService.listRecommendations(req.user.userId);
  }

  @Get()
  @ApiOperation({ summary: 'List care plans for the signed-in customer' })
  findAll(@Request() req: { user: { userId: string } }) {
    return this.carePlansService.findAll(req.user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific care plan owned by the customer' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.carePlansService.findOne(id, req.user.userId);
  }

  @Post(':id/regenerate')
  @ApiOperation({
    summary: 'Regenerate an owned care plan with explicit replacement consent',
  })
  regenerate(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Body() body: RegenerateCarePlanDto,
  ) {
    return this.aiCarePlanGeneratorService.regenerate(
      id,
      req.user.userId,
      body,
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit, pause, resume, or complete a care plan (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCarePlanDto,
  ) {
    return this.carePlansService.update(id, body);
  }

  @Post(':id/activities')
  @ApiOperation({ summary: 'Add a scheduled activity to an owned care plan' })
  createActivity(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Body() body: CreateCarePlanActivityDto,
  ) {
    return this.carePlansService.createActivity(id, req.user.userId, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a care plan and its routine tasks (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.carePlansService.remove(id);
  }
}
