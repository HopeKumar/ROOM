import { PlaybackQueueItemModel, IPlaybackQueueItem } from '../models/PlaybackQueueItem';

export class QueueRepository {
  static async findByRoom(roomId: string): Promise<IPlaybackQueueItem[]> {
    return PlaybackQueueItemModel.find({ roomId }).sort({ position: 1 }).lean();
  }

  static async addItem(data: Partial<IPlaybackQueueItem>): Promise<IPlaybackQueueItem> {
    let position = data.position;
    if (position === undefined) {
      const highest = await PlaybackQueueItemModel.findOne({ roomId: data.roomId })
        .sort({ position: -1 })
        .lean();
      position = highest ? highest.position + 1 : 1;
    }
    return PlaybackQueueItemModel.create({
      ...data,
      position,
      createdAt: new Date(),
    });
  }

  static async removeItem(roomId: string, itemId: string): Promise<boolean> {
    const res = await PlaybackQueueItemModel.deleteOne({ roomId, _id: itemId });
    return res.deletedCount > 0;
  }

  static async updatePosition(roomId: string, itemId: string, newPosition: number): Promise<void> {
    await PlaybackQueueItemModel.updateOne({ roomId, _id: itemId }, { position: newPosition });
  }

  static async advanceQueue(roomId: string): Promise<IPlaybackQueueItem | null> {
    const firstItem = await PlaybackQueueItemModel.findOne({ roomId }).sort({ position: 1 });
    if (!firstItem) return null;
    await PlaybackQueueItemModel.deleteOne({ _id: firstItem._id });
    return firstItem;
  }

  static async count(): Promise<number> {
    return PlaybackQueueItemModel.countDocuments();
  }
}

