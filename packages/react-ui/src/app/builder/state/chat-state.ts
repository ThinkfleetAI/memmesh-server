import { apId, FileResponseInterface } from '@activepieces/shared';
import { Static, Type } from '@sinclair/typebox';
import { StoreApi } from 'zustand';

import { ChatDrawerSource } from '@/lib/types';

import { BuilderState } from '../builder-hooks';

// Minimal local mirror of the (stripped) chat feature's Messages type.
// The chat drawer is out of scope for the memory build; these setters remain
// wired but are effectively no-ops since <ChatDrawer /> is not mounted.
export const Messages = Type.Array(
  Type.Object({
    role: Type.Union([Type.Literal('user'), Type.Literal('bot')]),
    textContent: Type.Optional(Type.String()),
    files: Type.Optional(Type.Array(FileResponseInterface)),
  }),
);
export type Messages = Static<typeof Messages>;

export type ChatState = {
  chatDrawerOpenSource: ChatDrawerSource | null;
  chatSessionMessages: Messages;
  chatSessionId: string | null;
  setChatDrawerOpenSource: (source: ChatDrawerSource | null) => void;
  setChatSessionMessages: (messages: Messages) => void;
  addChatMessage: (message: Messages[0]) => void;
  clearChatSession: () => void;
  setChatSessionId: (sessionId: string | null) => void;
};

export const createChatState = (
  set: StoreApi<BuilderState>['setState'],
): ChatState => {
  return {
    chatDrawerOpenSource: null,
    chatSessionMessages: [],
    chatSessionId: apId(),
    setChatDrawerOpenSource: (source: ChatDrawerSource | null) =>
      set({ chatDrawerOpenSource: source }),
    setChatSessionMessages: (messages: Messages) =>
      set({ chatSessionMessages: messages }),
    addChatMessage: (message: Messages[0]) =>
      set((state) => ({
        chatSessionMessages: [...state.chatSessionMessages, message],
      })),
    clearChatSession: () =>
      set({ chatSessionMessages: [], chatSessionId: null }),
    setChatSessionId: (sessionId: string | null) =>
      set({ chatSessionId: sessionId }),
  };
};
