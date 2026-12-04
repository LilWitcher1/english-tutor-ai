import { MINI_STORIES_BATCH_A } from './miniStoriesBatchA';
import { MINI_STORIES_BATCH_B } from './miniStoriesBatchB';
import type { MiniStory } from './miniStoriesTypes';

export * from './miniStoriesTypes';

export const MINI_STORIES: readonly MiniStory[] = [
  ...MINI_STORIES_BATCH_A,
  ...MINI_STORIES_BATCH_B,
];

export function getMiniStoryById(storyId: string): MiniStory | null {
  return MINI_STORIES.find((story) => story.id === storyId) ?? null;
}
