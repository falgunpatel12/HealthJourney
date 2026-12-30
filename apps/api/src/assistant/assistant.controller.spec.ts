import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { ConversationChatService } from './conversation-chat.service';
import { ConversationsService } from './conversations.service';
import { UserThrottlerGuard } from './guards/user-throttler.guard';

describe('AssistantController', () => {
  let controller: AssistantController;

  const assistantServiceMock = {
    ask: jest.fn(),
  };

  const conversationsServiceMock = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    rename: jest.fn(),
    remove: jest.fn(),
  };

  const conversationChatServiceMock = {
    sendMessage: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])],
      controllers: [AssistantController],
      providers: [
        { provide: AssistantService, useValue: assistantServiceMock },
        { provide: ConversationsService, useValue: conversationsServiceMock },
        {
          provide: ConversationChatService,
          useValue: conversationChatServiceMock,
        },
        UserThrottlerGuard,
      ],
    }).compile();

    controller = module.get<AssistantController>(AssistantController);
  });

  it('delegates ask to AssistantService with authenticated userId', async () => {
    assistantServiceMock.ask.mockResolvedValue({ outcome: 'ANSWERED' });

    await controller.ask(
      { user: { userId: 'user-1' } },
      { question: 'How does sleep help?' },
    );

    expect(assistantServiceMock.ask).toHaveBeenCalledWith(
      'user-1',
      'How does sleep help?',
    );
  });

  it('delegates conversation CRUD endpoints with authenticated userId', async () => {
    await controller.createConversation(
      { user: { userId: 'user-1' } },
      { title: 'Topic' },
    );
    await controller.listConversations(
      { user: { userId: 'user-1' } },
      { page: 1, limit: 10 },
    );
    await controller.getConversation(
      'conv-1',
      { user: { userId: 'user-1' } },
      { page: 1, limit: 20 },
    );
    await controller.renameConversation(
      'conv-1',
      { user: { userId: 'user-1' } },
      { title: 'Updated' },
    );
    await controller.deleteConversation('conv-1', {
      user: { userId: 'user-1' },
    });

    expect(conversationsServiceMock.create).toHaveBeenCalledWith('user-1', {
      title: 'Topic',
    });
    expect(conversationsServiceMock.findAll).toHaveBeenCalledWith('user-1', {
      page: 1,
      limit: 10,
    });
    expect(conversationsServiceMock.findOne).toHaveBeenCalledWith(
      'conv-1',
      'user-1',
      { page: 1, limit: 20 },
    );
    expect(conversationsServiceMock.rename).toHaveBeenCalledWith(
      'conv-1',
      'user-1',
      { title: 'Updated' },
    );
    expect(conversationsServiceMock.remove).toHaveBeenCalledWith(
      'conv-1',
      'user-1',
    );
  });

  it('delegates sendMessage to ConversationChatService with authenticated userId', async () => {
    conversationChatServiceMock.sendMessage.mockResolvedValue({
      replayed: false,
    });

    await controller.sendMessage(
      'conv-1',
      { user: { userId: 'user-1' } },
      { content: 'What should I focus on today?', clientMessageId: 'key-1' },
    );

    expect(conversationChatServiceMock.sendMessage).toHaveBeenCalledWith(
      'conv-1',
      'user-1',
      { content: 'What should I focus on today?', clientMessageId: 'key-1' },
    );
  });
});
