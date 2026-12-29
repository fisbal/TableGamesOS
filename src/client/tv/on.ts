import { createContext, useContext } from 'react';

/** Is this board drawn on the TV? */
export const OnTv = createContext(false);
export const useTv = () => useContext(OnTv);
