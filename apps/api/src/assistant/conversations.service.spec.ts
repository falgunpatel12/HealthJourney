import { NotFoundException } from '@nestjs/common';
import { MessageRole, MessageStatus } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import {
  ConversationsService,
  DEFAULT_CONVERSATION_TITLE,
} from './conversations.service';

describe('ConversationsService', () => {
  const prismaMock = {
    conversation: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    message: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };

  let service: ConversationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ConversationsService(prismaMock as unknown as PrismaService);
  });

  describe('create', () => {
    it('creates a conversation with default title when omitted or blank', async () => {
      const now = new Date('2026-12-30T10:00:00.000Z');
      prismaMock.conversation.create.mockResolvedValue({
        id: 'conv-1',
        title: DEFAULT_CONVERSATION_TITLE,
        createdAt: now,
        updatedAt: now,
      });

      const result = await service.create('user-1', {});

      expect(prismaMock.conversation.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          title: 'New conversation',
        },
        select: {
          id: true,
          title: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      expect(result.title).toBe('New conversation');
    });

    it('creates a conversation with trimmed custom title', async () => {
      const now = new Date('2026-12-30T10:00:00.000Z');
      prismaMock.conversation.create.mockResolvedValue({
        id: 'conv-2',
        title: 'Sleep check-in',
        createdAt: now,
        updatedAt: now,
      });

      const result = await service.create('user-1', {
        title: '  Sleep check-in  ',
      });

      expect(prismaMock.conversation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { userId: 'user-1', title: 'Sleep check-in' },
        }),
      );
      expect(result.title).toBe('Sleep check-in');
    });
  });

  describe('findAll', () => {
    it('scopes to authenticated user, paginates, sorts by updatedAt desc, and builds truncated preview', async () => {
      const now = new Date('2026-12-30T10:00:00.000Z');
      const longMessage = 'A'.repeat(150);

      prismaMock.conversation.findMany.mockResolvedValue([
        {
          id: 'conv-2',
          title: 'Latest',
          createdAt: now,
          updatedAt: now,
          _count: { messages: 4 },
          messages: [
            {
              id: 'msg-4',
              role: MessageRole.ASSISTANT,
              content: `  ${longMessage}  `,
              status: MessageStatus.COMPLETED,
              createdAt: now,
            },
          ],
        },
        {
          id: 'conv-1',
          title: 'Empty',
          createdAt: now,
          updatedAt: now,
          _count: { messages: 0 },
          messages: [],
        },
      ]);
      prismaMock.conversation.count.mockResolvedValue(5);

      const result = await service.findAll('user-1', { page: 2, limit: 2 });

      expect(prismaMock.conversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
          skip: 2,
          take: 2,
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        }),
      );
      expect(prismaMock.conversation.count).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });

      expect(result.meta).toEqual({
        total: 5,
        page: 2,
        limit: 2,
        totalPages: 3,
      });
      expect(result.data[0].messageCount).toBe(4);
      expect(result.data[0].lastMessage?.preview.length).toBeLessThanOrEqual(
        120,
      );
      expect(result.data[0].lastMessage?.preview.endsWith('…')).toBe(true);
      expect(result.data[1].messageCount).toBe(0);
      expect(result.data[1].lastMessage).toBeNull();
    });
  });

  describe('findOne', () => {
    it('returns conversation with paginated chronological messages for owner', async () => {
      const t1 = new Date('2026-12-30T10:00:00.000Z');
      const t2 = new Date('2026-12-30T10:01:00.000Z');
      prismaMock.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        title: 'Routine help',
        createdAt: t1,
        updatedAt: t2,
      });
      prismaMock.message.findMany.mockResolvedValue([
        {
          id: 'msg-1',
          conversationId: 'conv-1',
          role: MessageRole.USER,
          content: 'First',
          status: MessageStatus.COMPLETED,
          outcome: null,
          sources: null,
          disclaimer: null,
          createdAt: t1,
        },
        {
          id: 'msg-2',
          conversationId: 'conv-1',
          role: MessageRole.ASSISTANT,
          content: 'Second',
          status: MessageStatus.COMPLETED,
          outcome: 'ANSWERED',
          sources: [],
          disclaimer: 'Wellness only',
          createdAt: t2,
        },
      ]);
      prismaMock.message.count.mockResolvedValue(2);

      const result = await service.findOne('conv-1', 'user-1', {
        page: 1,
        limit: 10,
      });

      expect(prismaMock.conversation.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'conv-1', userId: 'user-1' } }),
      );
      expect(prismaMock.message.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { conversationId: 'conv-1', conversation: { userId: 'user-1' } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          skip: 0,
          take: 10,
        }),
      );
      expect(result.messages.data.map((m) => m.id)).toEqual(['msg-1', 'msg-2']);
      expect(result.messages.meta).toEqual({
        total: 2,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
    });

    it('throws NotFoundException when conversation is missing or owned by another user', async () => {
      prismaMock.conversation.findFirst.mockResolvedValue(null);

      await expect(service.findOne('conv-other', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prismaMock.message.findMany).not.toHaveBeenCalled();
    });
  });

  describe('rename', () => {
    it('updates title atomically scoped by id and userId', async () => {
      const now = new Date('2026-12-30T10:05:00.000Z');
      prismaMock.conversation.updateMany.mockResolvedValue({ count: 1 });
      prismaMock.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        title: 'Renamed title',
        createdAt: now,
        updatedAt: now,
      });

      const result = await service.rename('conv-1', 'user-1', {
        title: '  Renamed title  ',
      });

      expect(prismaMock.conversation.updateMany).toHaveBeenCalledWith({
        where: { id: 'conv-1', userId: 'user-1' },
        data: { title: 'Renamed title' },
      });
      expect(result.title).toBe('Renamed title');
    });

    it('throws NotFoundException when renaming a missing or foreign conversation', async () => {
      prismaMock.conversation.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.rename('conv-other', 'user-1', { title: 'Nope' }),
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.conversation.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes conversation atomically scoped by id and userId', async () => {
      prismaMock.conversation.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.remove('conv-1', 'user-1');

      expect(prismaMock.conversation.deleteMany).toHaveBeenCalledWith({
        where: { id: 'conv-1', userId: 'user-1' },
      });
      expect(result).toEqual({ deleted: true, id: 'conv-1' });
    });

    it('throws NotFoundException when deleting a missing or foreign conversation', async () => {
      prismaMock.conversation.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('conv-other', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
