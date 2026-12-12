import { lookupAirport } from './airports';

/**
 * FAA airport events carry an airport code and sometimes their own position.
 * The local airport table is the source of truth for coordinates, so join each
 * event to it and add a short status line for the popup. Events at airports
 * outside the table keep the FAA position.
 */

type Event = Record<string, unknown>;

/** The FAA airport-events list: one object per airport, keyed by IATA code. */
export function isFaaAirportEvents(value: unknown): value is Event[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const event = item as Event;
    return typeof event.airportId === 'string' &&
      ('groundStop' in event || 'groundDelay' in event || 'airportClosure' in event ||
       'arrivalDelay' in event || 'departureDelay' in event || 'freeForm' in event);
  });
}

/** What is happening at the airport, in one line. */
function statusOf(event: Event): string {
  if (event.groundStop) return 'Ground stop';
  if (event.airportClosure) return 'Airport closure';
  const delay = event.groundDelay as Event | null;
  if (delay) {
    const avg = delay.avgDelay ?? delay.averageDelay;
    return avg ? `Ground delay · ${String(avg)} min` : 'Ground delay';
  }
  if (event.arrivalDelay) return 'Arrival delays';
  if (event.departureDelay) return 'Departure delays';
  if (event.freeForm) return 'Airport notice';
  return 'Airport status';
}

/** Add the airport table's position and a readable status to each event. */
export function joinFaaAirportEvents(value: unknown): unknown {
  if (!isFaaAirportEvents(value)) return value;
  return value.map(event => {
    const airport = lookupAirport(String(event.airportId ?? ''));
    const lat = airport?.lat ?? Number(event.latitude);
    const lon = airport?.lng ?? Number(event.longitude);
    const freeForm = event.freeForm as Event | null;
    const notice = freeForm && typeof freeForm.text === 'string' ? freeForm.text : null;
    return {
      ...event,
      lat,
      lon,
      status: statusOf(event),
      ...(notice ? { notice } : {}),
    };
  });
}
