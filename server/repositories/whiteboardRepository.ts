import { WhiteboardStrokeModel, IWhiteboardStroke } from '../models/WhiteboardStroke';

export class WhiteboardRepository {
  static async findByRoom(roomId: string): Promise<IWhiteboardStroke[]> {
    return WhiteboardStrokeModel.find({ roomId }).sort({ createdAt: 1 }).lean();
  }

  static async saveStroke(data: Partial<IWhiteboardStroke>): Promise<IWhiteboardStroke> {
    const stroke = new WhiteboardStrokeModel({
      ...data,
      createdAt: data.createdAt || Date.now(),
    });
    return stroke.save();
  }

  static async deleteStroke(roomId: string, strokeId: string): Promise<boolean> {
    const res = await WhiteboardStrokeModel.deleteOne({
      roomId,
      $or: [{ _id: strokeId }, { strokeId }],
    });
    return res.deletedCount > 0;
  }

  static async clearStrokes(roomId: string): Promise<number> {
    const res = await WhiteboardStrokeModel.deleteMany({ roomId });
    return res.deletedCount;
  }

  static async count(): Promise<number> {
    return WhiteboardStrokeModel.countDocuments();
  }
}

