'use client'
import React, { createContext, useContext, useState, useEffect } from 'react';
import { ElectionEvent, CANDIDATES_PRESIDENTIAL } from '../lib/events';
import { pickPreferredPhotoUrl } from '../lib/candidate-photo';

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

  const fetchEvents = async (attempt = 0): Promise<void> => {
    try {
      const res = await fetch('/api/setup/events');
      if (!res.ok && attempt < 3) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        return fetchEvents(attempt + 1);
      }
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
            reportingCenters: e.reportingCenters || 0,
            description: e.description || '',
            candidates: (e.candidates || []).map((c: any) => {
              const preferredPhoto = pickPreferredPhotoUrl(c.photoUrl, c.photoPath);
              return {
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
                photoUrl: preferredPhoto,
                photoPath: preferredPhoto || c.photoPath || '',
                ballotPosition: c.ballotPosition,
              };
            })
          }));

          setAllEvents(mapped);
          
          // Check if previously selected event is saved in localStorage
          let preferredId: string | null = null;
          if (typeof window !== 'undefined') {
            preferredId = localStorage.getItem('ndc_selected_event_id');
          }

          const existing = mapped.find(e => e.id === preferredId);
          const active = existing || mapped.find(e => e.status === 'Active') || mapped[0];
          setSelectedEvent(active);
        }
      }
    } catch (err) {
      console.error('Error loading events in context:', err);
      if (attempt < 3 && (typeof navigator === 'undefined' || navigator.onLine)) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        return fetchEvents(attempt + 1);
      }
    }
  };

  const handleSetSelectedEvent = (evt: ElectionEvent) => {
    setSelectedEvent(evt);
    if (typeof window !== 'undefined' && evt?.id) {
      localStorage.setItem('ndc_selected_event_id', evt.id);
      window.dispatchEvent(new CustomEvent('election-event-changed', { detail: evt }));
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  return (
    <EventContext.Provider value={{ selectedEvent, setSelectedEvent: handleSetSelectedEvent, allEvents, refreshEvents: fetchEvents }}>
      {children}
    </EventContext.Provider>
  );
}

export function useEvent() {
  return useContext(EventContext);
}
