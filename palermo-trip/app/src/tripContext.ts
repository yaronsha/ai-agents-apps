import { createContext, useContext } from "react";
import { publicTrip, type Choices, type Trip } from "@trip/shared";

/** The itinerary plus hotels and flights, once the worker has sent them (see api.loadPrivate). */
export const TripContext = createContext<Trip>(publicTrip);
export const useTrip = () => useContext(TripContext);

export interface Choosing {
  choices: Choices;
  /** Saves a choice for every phone; the promise fails when only this phone has it for now. */
  choose: (key: string, value: string) => Promise<void>;
}
export const ChoiceContext = createContext<Choosing>({ choices: {}, choose: async () => {} });
export const useChoices = () => useContext(ChoiceContext);
