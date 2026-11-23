import { queryOptions, useQuery } from '@tanstack/react-query';
import { commands, type EventInput_Deserialize } from '../../bindings';
import { useCoreMutation } from '../entities/api';

export const eventsQuery = queryOptions({
  queryKey: ['events'],
  queryFn: () => commands.listEvents(),
});

export const journalTimelineQuery = queryOptions({
  queryKey: ['journal-timeline'],
  queryFn: () => commands.journalTimeline(),
});

export const useEvents = () => useQuery(eventsQuery);
export const useJournalTimeline = () => useQuery(journalTimelineQuery);

const eventKeys = [eventsQuery.queryKey, journalTimelineQuery.queryKey];

export const useCreateEvent = () =>
  useCoreMutation((input: EventInput_Deserialize) => commands.createEvent(input), eventKeys);

export const useUpdateEvent = () =>
  useCoreMutation(
    ({ id, input }: { id: string; input: EventInput_Deserialize }) =>
      commands.updateEvent(id, input),
    eventKeys,
  );

export const useDeleteEvent = () =>
  useCoreMutation((id: string) => commands.deleteEvent(id), eventKeys);
