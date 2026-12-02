import { MessageModel, IMessage } from '../models/Message';

export class MessageRepository {
  static async create(data: {
    roomId: string;
    senderId: string;
    senderDisplayName: string;
    senderPhotoURL?: string;
    message: string;
    text?: string;
    messageType?: 'text' | 'system' | 'reaction';
    isAI?: boolean;
  }): Promise<IMessage> {
    return MessageModel.create({
      roomId: data.roomId,
      senderId: data.senderId,
      senderDisplayName: data.senderDisplayName,
      senderPhotoURL: data.senderPhotoURL || '',
      sender: data.senderDisplayName,
      avatar: data.senderPhotoURL || '',
      message: data.message,
      text: data.text || data.message,
      messageType: data.messageType || 'text',
      isAI: !!data.isAI,
      createdAt: new Date(),
    });
  }

  static async findByRoom(roomId: string, limit = 100): Promise<IMessage[]> {
    return MessageModel.find({ roomId, deletedAt: null })
      .sort({ createdAt: 1 })
      .limit(limit)
      .lean();
  }

  static async delete(messageId: string): Promise<boolean> {
    const res = await MessageModel.findByIdAndUpdate(messageId, { deletedAt: new Date() });
    return !!res;
  }

  static async count(): Promise<number> {
    return MessageModel.countDocuments();
  }
}

