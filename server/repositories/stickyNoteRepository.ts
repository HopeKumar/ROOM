import { StickyNoteModel, IStickyNote } from '../models/StickyNote';

export class StickyNoteRepository {
  static async findByRoom(roomId: string): Promise<IStickyNote[]> {
    return StickyNoteModel.find({ roomId }).sort({ createdAt: 1 }).lean();
  }

  static async create(data: Partial<IStickyNote>): Promise<IStickyNote> {
    return StickyNoteModel.create({
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  static async update(noteId: string, roomId: string, updates: Partial<IStickyNote>): Promise<IStickyNote | null> {
    return StickyNoteModel.findOneAndUpdate(
      { _id: noteId, roomId },
      { $set: { ...updates, updatedAt: new Date() } },
      { new: true }
    );
  }

  static async delete(noteId: string, roomId: string): Promise<boolean> {
    const res = await StickyNoteModel.deleteOne({ _id: noteId, roomId });
    return res.deletedCount > 0;
  }

  static async count(): Promise<number> {
    return StickyNoteModel.countDocuments();
  }
}

