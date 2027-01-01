// Package traffic: road traffic, tram and bus, pedestrians, traffic lights. The simulation itself lives in ./core and runs without a browser.
import type { ISystem } from '../core/types';
import { Hub } from './hub';
import { PeopleSystem } from './people';
import { SignalSystem } from './signals';
import { TrafficSystem } from './traffic';
import { TransitSystem } from './transit';

export { Hub, PeopleSystem, SignalSystem, TrafficSystem, TransitSystem };
export function createSystems(): ISystem[] { const h = new Hub(); return [new TrafficSystem(h), new TransitSystem(h), new PeopleSystem(h), new SignalSystem(h)]; }
