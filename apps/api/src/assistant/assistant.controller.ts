import { Body, Controller, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AssistantService } from './assistant.service';
import { AskAssistantDto } from './dto/ask-assistant.dto';
import { UserThrottlerGuard } from './guards/user-throttler.guard';

@ApiTags('Assistant')
@ApiBearerAuth()
@Controller('assistant')
@UseGuards(JwtAuthGuard, UserThrottlerGuard)
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Post('ask')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Ask the wellness care-coach assistant a question grounded in approved content and active plan context',
  })
  ask(
    @Request() req: { user: { userId: string } },
    @Body() body: AskAssistantDto,
  ) {
    return this.assistantService.ask(req.user.userId, body.question);
  }
}
