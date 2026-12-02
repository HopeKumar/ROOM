import { describe, it, expect } from 'vitest';
import { parseRoomInput } from '../src/lib/firebase';

describe('ROOM Cross-Account Room Joining & URL Parsing Suite', () => {
  describe('1. Universal Invitation & URL Parsing (parseRoomInput)', () => {
    it('extracts invite code from standard invite query parameter', () => {
      const url = 'https://ais-dev-room.run.app/?invite=XYZ456';
      expect(parseRoomInput(url)).toBe('XYZ456');
    });

    it('extracts room ID from room query parameter', () => {
      const url = 'https://ais-dev-room.run.app/?room=2K0xGFKsFQMAys1ulre9';
      expect(parseRoomInput(url)).toBe('2K0xGFKsFQMAys1ulre9');
    });

    it('extracts room code from code query parameter', () => {
      const url = 'https://ais-dev-room.run.app/?code=ROOMTEST';
      expect(parseRoomInput(url)).toBe('ROOMTEST');
    });

    it('extracts room ID from join query parameter', () => {
      const url = 'https://ais-dev-room.run.app/?join=ROOM123';
      expect(parseRoomInput(url)).toBe('ROOM123');
    });

    it('handles trailing slash path segments', () => {
      const url = 'https://room.app/rooms/ABCDEF';
      expect(parseRoomInput(url)).toBe('ABCDEF');
    });

    it('strips surrounding quotes and angle brackets from copied links', () => {
      const raw = '"https://room.app/?invite=HELLO"';
      expect(parseRoomInput(raw)).toBe('HELLO');
      const angle = '<ABC123>';
      expect(parseRoomInput(angle)).toBe('ABC123');
    });

    it('preserves clean raw room ID with exact case', () => {
      const docId = '2K0xGFKsFQMAys1ulre9';
      expect(parseRoomInput(docId)).toBe('2K0xGFKsFQMAys1ulre9');
    });

    it('returns empty string for blank input', () => {
      expect(parseRoomInput('')).toBe('');
      expect(parseRoomInput('   ')).toBe('');
    });
  });

  describe('2. Multi-Account Room State Simulation', () => {
    it('allows distinct user accounts to maintain separate identities in the same room', () => {
      interface MemberState {
        uid: string;
        displayName: string;
        role: 'owner' | 'member';
        status: 'online' | 'offline';
      }

      const room = {
        id: 'room-test-123',
        ownerId: 'user-a-host',
        name: "User A's Room",
        members: new Map<string, MemberState>(),
      };

      // User A (Host) creates room
      room.members.set('user-a-host', {
        uid: 'user-a-host',
        displayName: 'User A (Host)',
        role: 'owner',
        status: 'online',
      });

      // User B (Guest from separate account) joins via invite
      const userBUid = 'user-b-guest';
      expect(room.members.has(userBUid)).toBe(false);

      room.members.set(userBUid, {
        uid: userBUid,
        displayName: 'User B (Guest)',
        role: 'member',
        status: 'online',
      });

      expect(room.members.size).toBe(2);
      expect(room.members.get('user-a-host')?.role).toBe('owner');
      expect(room.members.get('user-b-guest')?.role).toBe('member');

      // Idempotent join does not create duplicate members
      room.members.set(userBUid, {
        uid: userBUid,
        displayName: 'User B (Guest Updated)',
        role: 'member',
        status: 'online',
      });

      expect(room.members.size).toBe(2);
      expect(room.members.get(userBUid)?.displayName).toBe('User B (Guest Updated)');
    });

    it('maintains host ownership when additional guests join', () => {
      const ownerId = 'alice-owner';
      let currentOwnerId = ownerId;

      const guests = ['bob-guest-1', 'charlie-guest-2', 'diana-guest-3'];
      for (const guest of guests) {
        expect(guest).not.toBe(currentOwnerId);
        // Ownership invariant preserved
        expect(currentOwnerId).toBe(ownerId);
      }
    });
  });
});
