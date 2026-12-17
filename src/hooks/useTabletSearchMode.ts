import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  isCompactKeyboardViewport,
  isTouchPrimaryDevice,
} from "../utils/tabletSearch.ts";

export function useTabletSearchMode(options: { onClearQuery: () => void }) {
  const { onClearQuery } = options;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const vv = window.visualViewport;
    return isCompactKeyboardViewport(vv?.height ?? window.innerHeight, window.innerHeight);
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => {
      const vv = window.visualViewport;
      setIsCompactViewport(
        isCompactKeyboardViewport(vv?.height ?? window.innerHeight, window.innerHeight)
      );
    };
    update();
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, []);

  const isKeyboardCompactMode =
    isSearchFocused && (isCompactViewport || isTouchPrimaryDevice());

  const handleFocus = () => setIsSearchFocused(true);
  const handleBlur = () => setIsSearchFocused(false);
  const dismissKeyboard = () => {
    inputRef.current?.blur();
    setIsSearchFocused(false);
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dismissKeyboard();
    } else if (e.key === "Escape") {
      onClearQuery();
      dismissKeyboard();
    }
  };

  const handleListTouchMove = () => {
    if (isSearchFocused) {
      dismissKeyboard();
    }
  };

  return {
    inputRef,
    isSearchFocused,
    isKeyboardCompactMode,
    handleFocus,
    handleBlur,
    dismissKeyboard,
    handleSearchKeyDown,
    handleListTouchMove,
  };
}
