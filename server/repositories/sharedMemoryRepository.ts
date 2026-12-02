import { SharedMemoryModel, ISharedMemory } from '../models/SharedMemory';

export class SharedMemoryRepository {
  static async findAll(limit = 50): Promise<ISharedMemory[]> {
    return SharedMemoryModel.find().sort({ createdAt: -1 }).limit(limit).lean();
  }

  static async findById(id: string): Promise<ISharedMemory | null> {
    return SharedMemoryModel.findById(id);
  }

  static async create(data: Partial<ISharedMemory>): Promise<ISharedMemory> {
    return SharedMemoryModel.create({
      ...data,
      createdAt: new Date(),
    });
  }

  static async addComment(
    memoryId: string,
    comment: { author: string; avatar: string; text: string; timestamp: string }
  ): Promise<ISharedMemory | null> {
    const newComment = {
      id: Math.random().toString(36).substring(2, 9),
      ...comment,
    };
    return SharedMemoryModel.findByIdAndUpdate(
      memoryId,
      { $push: { comments: newComment } },
      { new: true }
    );
  }

  static async incrementLikes(memoryId: string): Promise<ISharedMemory | null> {
    return SharedMemoryModel.findByIdAndUpdate(
      memoryId,
      { $inc: { likesCount: 1 } },
      { new: true }
    );
  }

  static async count(): Promise<number> {
    return SharedMemoryModel.countDocuments();
  }
}

