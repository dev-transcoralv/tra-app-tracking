import { router } from "expo-router";
import {
  createContext,
  PropsWithChildren,
  useState,
  useEffect,
  useRef,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { login } from "../services/odoo/login";
import { setUnauthorizedHandler } from "../services/odoo/http";
import { getToken, setToken, deleteToken } from "./secureToken";
import { ResponseLogin, Driver } from "../shared.types";
import Toast from "react-native-toast-message";

type AuthState = {
  driver: Driver | null;
  /** true mientras se restaura la sesión guardada en AsyncStorage (QA-07). */
  isLoading: boolean;
  isLoggedIn: boolean;
  logIn: (username: string, password: string) => void;
  logOut: () => void;
};

export const AuthContext = createContext<AuthState>({
  driver: null,
  isLoading: true,
  isLoggedIn: false,
  logIn: (username: string, password: string) => {},
  logOut: () => {},
});

export function AuthProvider({ children }: PropsWithChildren) {
  const [driver, setDriver] = useState<Driver | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  // Varias pantallas piden datos a la vez: si el token venció, llegan varios
  // 401 seguidos. Solo el primero cierra sesión y muestra el aviso.
  const expiringRef = useRef(false);

  useEffect(() => {
    const loadDriver = async () => {
      try {
        const token = await getToken();
        const user = await AsyncStorage.getItem("driver");
        if (token && user) {
          setDriver(JSON.parse(user));
          setIsLoggedIn(true);
        } else {
          setIsLoggedIn(false);
        }
      } catch {
        // Storage ilegible o driver corrupto: se trata como sin sesión.
        setDriver(null);
        setIsLoggedIn(false);
      } finally {
        setIsLoading(false);
      }
    };
    loadDriver();
  }, []);

  const logIn = async (username: string, password: string) => {
    try {
      const data: ResponseLogin = await login(username, password);
      await setToken(data.token);
      await AsyncStorage.setItem("driver", JSON.stringify(data.employee));
      // driver antes que isLoggedIn: las pantallas protegidas usan driver.id
      setDriver(data.employee);
      expiringRef.current = false;
      setIsLoggedIn(true);
      router.replace("/");
    } catch (error: any) {
      Toast.show({
        type: "error",
        text1: error?.message || String(error),
      });
      throw error;
    }
  };

  const logOut = async () => {
    await deleteToken();
    await AsyncStorage.removeItem("driver");
    await AsyncStorage.removeItem("orderIdStarted");
    setDriver(null);
    setIsLoggedIn(false);
  };

  useEffect(() => {
    return setUnauthorizedHandler(() => {
      if (expiringRef.current) return;
      expiringRef.current = true;
      Toast.show({
        type: "error",
        text1: "Su sesión expiró. Ingrese nuevamente.",
      });
      logOut().catch(() => {
        // Aunque falle limpiar el almacenamiento, la sesión en memoria ya
        // no sirve; el guard de rutas lleva al login.
        setDriver(null);
        setIsLoggedIn(false);
      });
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{ driver, isLoading, isLoggedIn, logIn, logOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}
