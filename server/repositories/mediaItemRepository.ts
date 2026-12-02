import mongoose from 'mongoose';
import { MediaItemModel, IMediaItem } from '../models/MediaItem';

export class MediaItemRepository {
  static async findById(id: string): Promise<IMediaItem | null> {
    if (mongoose.Types.ObjectId.isValid(id)) {
      return MediaItemModel.findById(id);
    }
    return MediaItemModel.findOne({ _id: id });
  }

  static async findByOwner(ownerId: string): Promise<IMediaItem[]> {
    return MediaItemModel.find({ ownerId }).sort({ createdAt: -1 }).lean();
  }

  static async create(data: Partial<IMediaItem>): Promise<IMediaItem> {
    const item = new MediaItemModel(data);
    return item.save();
  }

  static async update(id: string, updates: Partial<IMediaItem>): Promise<IMediaItem | null> {
    return MediaItemModel.findByIdAndUpdate(id, updates, { new: true });
  }

  static async delete(id: string, ownerId: string): Promise<boolean> {
    const res = await MediaItemModel.deleteOne({ _id: id, ownerId });
    return res.deletedCount > 0;
  }

  static async count(): Promise<number> {
    return MediaItemModel.countDocuments();
  }
}

