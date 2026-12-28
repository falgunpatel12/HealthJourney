import {
  Controller,
  Delete,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseUUIDPipe,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { RoutinesService } from './routines.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateRoutineDto } from './dto/create-routine.dto';
import { UpdateRoutineDto } from './dto/update-routine.dto';

@ApiTags('Routines')
@ApiBearerAuth()
@Controller('routines')
@UseGuards(JwtAuthGuard)
export class RoutinesController {
  constructor(private readonly routinesService: RoutinesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a routine task on an active care plan (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  create(@Body() body: CreateRoutineDto) {
    return this.routinesService.create(body);
  }

  @Get()
  @ApiOperation({ summary: "Get today's scheduled routine tasks for the customer" })
  findAll(@Request() req: { user: { userId: string } }) {
    return this.routinesService.findAll(req.user.userId);
  }

  @Patch(':id/complete')
  @ApiOperation({ summary: 'Mark a scheduled routine task as completed for today' })
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.routinesService.complete(id, req.user.userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit or toggle a routine task (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateRoutineDto,
  ) {
    return this.routinesService.update(id, body);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a routine task and its completions (admin only)' })
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.routinesService.remove(id);
  }
}
