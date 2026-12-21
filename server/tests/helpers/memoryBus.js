import { EventEmitter } from 'node:events';

// Connects servers in one process the way Redis would: text only, never back to the
// sender. Set `down` to lose messages.
export function createMemoryNetwork() {
  const buses = new Set();
  const network = { down: false, sent: [] };
  network.connect = () => {
    const bus = new EventEmitter();
    bus.start = () => {};
    bus.stop = () => buses.delete(bus);
    bus.publish = (type, data) => {
      if (network.down) return;
      network.sent.push(type);
      const text = JSON.stringify(data);
      for (const other of buses) if (other !== bus) other.emit(type, JSON.parse(text));
    };
    bus.takePlace = async () => {
      throw new Error('no Redis');
    };
    buses.add(bus);
    return bus;
  };
  return network;
}
