import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  commands,
  type Doc_Deserialize,
  type GuidedPath_Serialize,
  type GuidedStep_Serialize,
  type TransferLabels,
} from '../../bindings';
import { entityKeys, guidedPathKey, useCoreMutation } from '../entities/api';
import { useAutosaveMutation } from '../entities/autosave';
import type { Doc } from '../entities/types';

const scratchpadKey = ['scratchpad'];

// Never refetched on its own: the editor only takes its first value, so a refetch could only
// bring text older than what the cache holds from the last edit.
export const useScratchpad = () =>
  useQuery({
    queryKey: scratchpadKey,
    queryFn: () => commands.getScratchpad(),
    staleTime: Infinity,
  });

export const useGuidedPath = () =>
  useQuery({ queryKey: guidedPathKey, queryFn: () => commands.getGuidedPath() });

/** Saves the scratchpad and keeps the cache current, so a remounted editor starts from the latest text. */
export function useSaveScratchpad() {
  const queryClient = useQueryClient();
  const { mutateAsync } = useAutosaveMutation((body: Doc_Deserialize | null) =>
    commands.setScratchpad(body),
  );
  return useCallback(
    (body: Doc_Deserialize | null) => {
      queryClient.setQueryData(scratchpadKey, body as Doc | null);
      return mutateAsync(body);
    },
    [queryClient, mutateAsync],
  );
}

/** Saves one step's fields; autosave is not an undo step, so nothing is invalidated. */
export function useSaveGuidedStep(index: number) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useAutosaveMutation((step: GuidedStep_Serialize) =>
    commands.saveGuidedStep(step),
  );
  return useCallback(
    (step: GuidedStep_Serialize) => {
      queryClient.setQueryData(
        guidedPathKey,
        (path: GuidedPath_Serialize | undefined) =>
          path && {
            steps: path.steps.map((view, i) => (i === index ? { ...view, data: step } : view)),
          },
      );
      return mutateAsync(step);
    },
    [queryClient, mutateAsync, index],
  );
}

export const useTransferStep = () =>
  useCoreMutation(
    ({ step, roomNames }: { step: number } & TransferLabels) =>
      commands.transferGuidedStep(step, { roomNames }),
    entityKeys,
  );
