import mongoose from 'mongoose';
import { RoomModel, IRoom, IActiveMedia } from '../models/Room';

export class RoomRepository {
  static async findById(id: string): Promise<IRoom | null> {
    if (mongoose.Types.ObjectId.isValid(id)) {
      const room = await RoomModel.findById(id);
      if (room) return room;
    }
    return RoomModel.findOne({ inviteCode: id.toUpperCase().trim() });
  }

  static async findByInviteCode(inviteCode: string): Promise<IRoom | null> {
    return RoomModel.findOne({ inviteCode: inviteCode.trim().toUpperCase() });
  }

  static async findPublicRooms(limit = 50): Promise<IRoom[]> {
    return RoomModel.find({ visibility: 'public' })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  static async findByOwnerId(ownerId: string): Promise<IRoom[]> {
    return RoomModel.find({ ownerId }).sort({ createdAt: -1 }).lean();
  }

  static async create(data: Partial<IRoom>): Promise<IRoom> {
    const room = new RoomModel({
      ...data,
      inviteCode: data.inviteCode?.toUpperCase().trim(),
      playbackUpdatedAt: new Date(),
      playbackRevision: 0,
      queueCounter: 0,
    });
    return room.save();
  }

  static async update(id: string, updates: Partial<IRoom>): Promise<IRoom | null> {
    return RoomModel.findByIdAndUpdate(id, updates, { new: true });
  }

  static async updatePlayback(
    roomId: string,
    isPlaying: boolean,
    currentTime: number,
    revision: number
  ): Promise<IRoom | null> {
    return RoomModel.findByIdAndUpdate(
      roomId,
      {
        isPlaying,
        currentTime,
        playbackRevision: revision,
        playbackUpdatedAt: new Date(),
      },
      { new: true }
    );
  }

  static async setActiveMedia(
    roomId: string,
    activeMedia: IActiveMedia | null,
    revision: number
  ): Promise<IRoom | null> {
    return RoomModel.findByIdAndUpdate(
      roomId,
      {
        activeMedia,
        activeMediaId: activeMedia?.mediaId || activeMedia?.id || null,
        activeMediaTitle: activeMedia?.title || null,
        activeMediaCategory: activeMedia?.category || null,
        activeMediaVideoUrl: activeMedia?.videoUrl || null,
        activeMediaThumbnail: activeMedia?.thumbnail || null,
        activeMediaDuration: activeMedia?.duration || null,
        activeMediaDescription: activeMedia?.description || null,
        activeMediaAddedBy: activeMedia?.addedBy || null,
        activeMediaAddedByUid: activeMedia?.addedByUid || null,
        isPlaying: false,
        currentTime: 0,
        playbackRevision: revision,
        playbackUpdatedAt: new Date(),
      },
      { new: true }
    );
  }

  static async incrementQueueCounter(roomId: string): Promise<number> {
    const updated = await RoomModel.findByIdAndUpdate(
      roomId,
      { $inc: { queueCounter: 1 } },
      { new: true }
    );
    return updated?.queueCounter || 1;
  }

  static async count(): Promise<number> {
    return RoomModel.countDocuments();
  }
}
