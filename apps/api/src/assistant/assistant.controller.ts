import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AssistantService } from './assistant.service';
import { ConversationChatService } from './conversation-chat.service';
import { ConversationsService } from './conversations.service';
import { AskAssistantDto } from './dto/ask-assistant.dto';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { ListConversationsQueryDto } from './dto/list-conversations-query.dto';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import { RenameConversationDto } from './dto/rename-conversation.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { UserThrottlerGuard } from './guards/user-throttler.guard';

@ApiTags('Assistant')
@ApiBearerAuth()
@Controller('assistant')
@UseGuards(JwtAuthGuard, UserThrottlerGuard)
export class AssistantController {
  constructor(
    private readonly assistantService: AssistantService,
    private readonly conversationsService: ConversationsService,
    private readonly conversationChatService: ConversationChatService,
  ) {}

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

  @Post('conversations')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Create a new AI Care Coach conversation for the signed-in user',
  })
  @ApiResponse({ status: 201, description: 'Conversation created' })
  createConversation(
    @Request() req: { user: { userId: string } },
    @Body() body: CreateConversationDto,
  ) {
    return this.conversationsService.create(req.user.userId, body);
  }

  @Get('conversations')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'List conversations owned by the signed-in user with message counts and latest previews',
  })
  @ApiResponse({ status: 200, description: 'Paginated conversation list' })
  listConversations(
    @Request() req: { user: { userId: string } },
    @Query() query: ListConversationsQueryDto,
  ) {
    return this.conversationsService.findAll(req.user.userId, query);
  }

  @Get('conversations/:id')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Get a conversation owned by the signed-in user with paginated chronological messages',
  })
  @ApiResponse({ status: 200, description: 'Conversation and messages' })
  @ApiResponse({ status: 404, description: 'Conversation not found' })
  getConversation(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Query() query: ListMessagesQueryDto,
  ) {
    return this.conversationsService.findOne(id, req.user.userId, query);
  }

  @Patch('conversations/:id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Rename a conversation owned by the signed-in user',
  })
  @ApiResponse({ status: 200, description: 'Conversation renamed' })
  @ApiResponse({ status: 404, description: 'Conversation not found' })
  renameConversation(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Body() body: RenameConversationDto,
  ) {
    return this.conversationsService.rename(id, req.user.userId, body);
  }

  @Delete('conversations/:id')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Delete a conversation owned by the signed-in user and cascade its messages',
  })
  @ApiResponse({ status: 200, description: 'Conversation deleted' })
  @ApiResponse({ status: 404, description: 'Conversation not found' })
  deleteConversation(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
  ) {
    return this.conversationsService.remove(id, req.user.userId);
  }

  @Post('conversations/:id/messages')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Send a message to a conversation and persist a context-aware AI Care Coach response',
  })
  @ApiResponse({ status: 201, description: 'Message sent and reply persisted' })
  @ApiResponse({ status: 400, description: 'Invalid message payload or UUID' })
  @ApiResponse({ status: 404, description: 'Conversation not found' })
  @ApiResponse({
    status: 409,
    description:
      'Duplicate clientMessageId is already in progress or previously failed',
  })
  @ApiResponse({
    status: 503,
    description: 'AI Care Coach provider temporarily unavailable',
  })
  sendMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user: { userId: string } },
    @Body() body: SendMessageDto,
  ) {
    return this.conversationChatService.sendMessage(id, req.user.userId, body);
  }
}
