import { WatchlistItemModel, IWatchlistItem } from '../models/WatchlistItem';

export class WatchlistRepository {
  static async findByRoom(roomId: string): Promise<IWatchlistItem[]> {
    return WatchlistItemModel.find({ roomId }).sort({ orderIndex: 1 }).lean();
  }

  static async addItem(data: Partial<IWatchlistItem>): Promise<IWatchlistItem> {
    const count = await WatchlistItemModel.countDocuments({ roomId: data.roomId });
    return WatchlistItemModel.create({
      ...data,
      orderIndex: data.orderIndex !== undefined ? data.orderIndex : count,
      createdAt: new Date(),
    });
  }

  static async removeItem(roomId: string, itemId: string): Promise<boolean> {
    const res = await WatchlistItemModel.deleteOne({ roomId, _id: itemId });
    return res.deletedCount > 0;
  }

  static async count(): Promise<number> {
    return WatchlistItemModel.countDocuments();
  }
}

