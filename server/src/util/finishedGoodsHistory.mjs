import { movementDay } from "./movementDate.mjs";

export class MovementError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export function movementGroup({ arithType, distributor, invoiceNumber, businessDay, createdAt, date }) {
    const sale = arithType === "sale";
    return {
        businessDay: businessDay ?? movementDay(createdAt ?? date),
        arithType,
        distributor: sale ? (distributor ?? "").trim() : "",
        invoiceNumber: sale ? (invoiceNumber ?? "").trim() : "",
    };
}

// Combine like lines, retaining separate unit prices so the total value stays exact.
export function combineMovements(entries) {
    const lines = new Map();
    const notes = new Set();
    for (const entry of entries) {
        for (const note of (entry.reason ?? "").split("\n")) {
            if (note.trim()) notes.add(note.trim());
        }
        for (const line of entry.products) {
            const key = JSON.stringify([line.productId, line.typeName, line.watts, line.price]);
            const previous = lines.get(key);
            if (previous) previous.quantity += line.quantity;
            else lines.set(key, { ...line });
        }
    }
    return { products: [...lines.values()], reason: [...notes].join("\n") };
}

// A row can span multiple older documents. Check the whole row before reversing its stock.
export function historyRevision(entries) {
    return entries.map((entry) => `${entry._id}:${entry.__v ?? 0}`).sort().join(",");
}

// Fold in legacy records for display and exports without changing past stock or deleting history.
export function groupedHistory(records) {
    const groups = new Map();
    for (const record of records) {
        const group = movementGroup(record);
        const key = JSON.stringify(group);
        if (!groups.has(key)) groups.set(key, { group, entries: [] });
        groups.get(key).entries.push(record);
    }
    // A backdated entry belongs with its movement day, regardless of when it was entered.
    return Array.from(groups.values(), ({ group, entries }) => ({
        ...entries[0], ...group, ...combineMovements(entries), date: new Date(group.businessDay),
        revision: historyRevision(entries),
    })).sort((a, b) => b.businessDay.localeCompare(a.businessDay));
}

export function deletedHistory(records) {
    const groups = new Map();
    for (const record of records) {
        for (const deletion of record.deletedMovements) {
            const id = deletion._id.toString();
            if (!groups.has(id)) groups.set(id, { group: movementGroup(record), entries: [] });
            groups.get(id).entries.push(deletion);
        }
    }
    return Array.from(groups.values(), ({ group, entries }) => ({
        ...group, ...combineMovements(entries), _id: entries[0]._id, deletedAt: entries[0].deletedAt,
    })).sort((a, b) => b.deletedAt - a.deletedAt);
}
