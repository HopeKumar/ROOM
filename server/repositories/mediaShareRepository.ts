import { MediaShareModel, IMediaShare } from '../models/MediaShare';

export class MediaShareRepository {
  static async findActiveShare(roomId: string, mediaId: string): Promise<IMediaShare | null> {
    return MediaShareModel.findOne({ roomId, mediaId, active: true });
  }

  static async findByRoom(roomId: string): Promise<IMediaShare[]> {
    return MediaShareModel.find({ roomId, active: true }).lean();
  }

  static async shareToRoom(data: {
    roomId: string;
    mediaId: string;
    ownerId: string;
    sharedBy: string;
  }): Promise<IMediaShare> {
    return MediaShareModel.findOneAndUpdate(
      { roomId: data.roomId, mediaId: data.mediaId },
      {
        $set: {
          ownerId: data.ownerId,
          sharedBy: data.sharedBy,
          active: true,
          revokedAt: null,
          createdAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );
  }

  static async revokeShare(roomId: string, mediaId: string): Promise<boolean> {
    const res = await MediaShareModel.updateOne(
      { roomId, mediaId },
      { $set: { active: false, revokedAt: new Date() } }
    );
    return res.modifiedCount > 0;
  }

  static async count(): Promise<number> {
    return MediaShareModel.countDocuments();
  }
}

