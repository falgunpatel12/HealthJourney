import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateConversationDto } from './dto/create-conversation.dto';
import type { ListConversationsQueryDto } from './dto/list-conversations-query.dto';
import type { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import type { RenameConversationDto } from './dto/rename-conversation.dto';

export const DEFAULT_CONVERSATION_TITLE = 'New conversation';
const LAST_MESSAGE_PREVIEW_MAX_LENGTH = 120;

const CONVERSATION_SELECT = {
  id: true,
  title: true,
  createdAt: true,
  updatedAt: true,
} as const;

const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  role: true,
  content: true,
  status: true,
  outcome: true,
  sources: true,
  disclaimer: true,
  createdAt: true,
} as const;

function buildMessagePreview(content: string): string {
  const normalized = content.replace(/\s+/g, ' ').trim();
  if (normalized.length <= LAST_MESSAGE_PREVIEW_MAX_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, LAST_MESSAGE_PREVIEW_MAX_LENGTH - 1).trimEnd()}…`;
}

@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateConversationDto = {}) {
    const title = dto.title?.trim() || DEFAULT_CONVERSATION_TITLE;

    return this.prisma.conversation.create({
      data: {
        userId,
        title,
      },
      select: CONVERSATION_SELECT,
    });
  }

  async findAll(userId: string, query: ListConversationsQueryDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const where = { userId };

    const [conversations, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: {
          ...CONVERSATION_SELECT,
          _count: {
            select: {
              messages: true,
            },
          },
          messages: {
            take: 1,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {
              id: true,
              role: true,
              content: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.conversation.count({ where }),
    ]);

    const data = conversations.map((conversation) => {
      const latest = conversation.messages[0] ?? null;

      return {
        id: conversation.id,
        title: conversation.title,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
        messageCount: conversation._count.messages,
        lastMessage: latest
          ? {
              id: latest.id,
              role: latest.role,
              preview: buildMessagePreview(latest.content),
              status: latest.status,
              createdAt: latest.createdAt,
            }
          : null,
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(
    id: string,
    userId: string,
    query: ListMessagesQueryDto = {},
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const conversation = await this.prisma.conversation.findFirst({
      where: { id, userId },
      select: CONVERSATION_SELECT,
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    const messageWhere = {
      conversationId: conversation.id,
      conversation: { userId },
    };

    const [messages, total] = await Promise.all([
      this.prisma.message.findMany({
        where: messageWhere,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: MESSAGE_SELECT,
      }),
      this.prisma.message.count({ where: messageWhere }),
    ]);

    return {
      ...conversation,
      messages: {
        data: messages,
        meta: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    };
  }

  async rename(id: string, userId: string, dto: RenameConversationDto) {
    const updated = await this.prisma.conversation.updateMany({
      where: { id, userId },
      data: { title: dto.title.trim() },
    });

    if (updated.count === 0) {
      throw new NotFoundException('Conversation not found');
    }

    const conversation = await this.prisma.conversation.findFirst({
      where: { id, userId },
      select: CONVERSATION_SELECT,
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  async remove(id: string, userId: string) {
    const deleted = await this.prisma.conversation.deleteMany({
      where: { id, userId },
    });

    if (deleted.count === 0) {
      throw new NotFoundException('Conversation not found');
    }

    return { deleted: true, id };
  }
}
