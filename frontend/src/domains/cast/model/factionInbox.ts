import { create } from "zustand";

/** A faction another page asked the Factions page to show. */
export const useFactionInbox = create<{ show: string | null }>(() => ({ show: null }));

export const showFaction = (id: string) => useFactionInbox.setState({ show: id });
export const takeFactionInbox = () => useFactionInbox.setState({ show: null });
