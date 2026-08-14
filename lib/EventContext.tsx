'use client'
import React, { createContext, useContext, useState, useEffect } from 'react';
import { ElectionEvent, CANDIDATES_PRESIDENTIAL } from '../lib/events';

interface EventContextValue {
  selectedEvent:    ElectionEvent;
  setSelectedEvent: (event: ElectionEvent) => void;
  allEvents:        ElectionEvent[];
  refreshEvents:    () => Promise<void>;
}

const DEFAULT_EVENT: ElectionEvent = {
  id: '',
  name: 'No Active Election Event',
  type: 'Presidential Primary',
  date: new Date().toISOString().split('T')[0],
  status: 'Active',
  scope: 'national',
  candidates: [],
  registeredMembers: 0,
  totalVotingCenters: 0,
  reportingCenters: 0,
  description: 'Please configure an active election event in Setup & Administration.'
};

const EventContext = createContext<EventContextValue>({
  selectedEvent:    DEFAULT_EVENT,
  setSelectedEvent: () => {},
  allEvents:        [],
  refreshEvents:    async () => {},
});

export function EventProvider({ children }: { children: React.ReactNode }) {
  const [allEvents, setAllEvents] = useState<ElectionEvent[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<ElectionEvent>(DEFAULT_EVENT);

  const fetchEvents = async () => {
    try {
      const res = await fetch('/api/setup/events');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          // Map DB events into ElectionEvent type format
          const mapped: ElectionEvent[] = data.map((e: any) => ({
            id: e.id,
            name: e.name,
            type: e.type || 'Presidential Primary',
            date: e.date,
            status: e.status,
            scope: (e.scope?.toLowerCase() as any) || 'national',
            registeredMembers: e.registeredMembers || 0,
            totalVotingCenters: e.totalCenters || 0,
            reportingCenters: 0,
            description: e.description || '',
            candidates: (e.candidates || []).map((c: any) => ({
              id: c.id,
              name: c.name,
              shortName: c.shortName,
              code: c.code,
              currentRole: c.currentRole || '',
              colorClass: 'bg-emerald-500',
              textClass: 'text-emerald-700',
              borderClass: 'border-emerald-300',
              bgLightClass: 'bg-emerald-50',
              colorHex: c.colorHex || '#10b981',
              photoUrl: c.photoUrl || '',
              photoPath: c.photoPath || c.photoUrl || '',
            }))
          }));

          setAllEvents(mapped);
          const active = mapped.find(e => e.status === 'Active') || mapped[0];
          setSelectedEvent(active);
        }
      }
    } catch (err) {
      console.error('Error loading events in context:', err);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  return (
    <EventContext.Provider value={{ selectedEvent, setSelectedEvent, allEvents, refreshEvents: fetchEvents }}>
      {children}
    </EventContext.Provider>
  );
}

export function useEvent() {
  return useContext(EventContext);
}
