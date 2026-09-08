import { UnreadMessagesContext, useUnreadMessageCountSource } from "../hooks/useUnreadMessageCount";
import { useAuth } from "./AuthContext";

export function UnreadMessagesProvider({ children }) {
  const { user } = useAuth();
  const value = useUnreadMessageCountSource(user);

  return (
    <UnreadMessagesContext.Provider value={value}>
      {children}
    </UnreadMessagesContext.Provider>
  );
}
