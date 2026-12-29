import React, { useEffect, useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
  BookOpen,
  CheckSquare,
  Inbox,
  LayoutDashboard,
  Megaphone,
  Menu,
  Timer,
  Users,
} from "lucide-react-native";

import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import { getWorkspaceLabels } from "../utils/workspace";
import { SplashScreen } from "../screens/auth/SplashScreen";
import { LandingScreen } from "../screens/auth/LandingScreen";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { RegisterScreen } from "../screens/auth/RegisterScreen";
import { TodayScreen } from "../screens/student/TodayScreen";
import { TasksScreen } from "../screens/student/TasksScreen";
import { SubjectsScreen } from "../screens/student/SubjectsScreen";
import { FocusScreen } from "../screens/student/FocusScreen";
import {
  MoreScreen,
  NotificationsScreen,
  ProfileSettingsScreen,
  StudentSupportScreen,
} from "../screens/student/MoreScreen";
import { AdminDashboardScreen } from "../screens/admin/AdminDashboardScreen";
import { AdminUsersScreen } from "../screens/admin/AdminUsersScreen";
import { AdminSupportScreen } from "../screens/admin/AdminSupportScreen";
import { AdminAnnouncementsScreen } from "../screens/admin/AdminAnnouncementsScreen";
import {
  AdminActivityScreen,
  AdminEngagementScreen,
  AdminMoreScreen,
  AdminReportsScreen,
} from "../screens/admin/AdminMoreScreen";

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function StudentTabs() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const ws = getWorkspaceLabels(user);
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: palette.surface, borderTopColor: palette.border },
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.muted,
      }}
    >
      <Tab.Screen
        name="TodayTab"
        component={TodayScreen}
        options={{ title: "Today", tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} /> }}
      />
      <Tab.Screen
        name="TasksTab"
        component={TasksScreen}
        options={{ title: "Tasks", tabBarIcon: ({ color, size }) => <CheckSquare color={color} size={size} /> }}
      />
      <Tab.Screen
        name="SubjectsTab"
        component={SubjectsScreen}
        options={{ title: ws.groupPlural, tabBarIcon: ({ color, size }) => <BookOpen color={color} size={size} /> }}
      />
      <Tab.Screen
        name="FocusTab"
        component={FocusScreen}
        options={{ title: "Focus", tabBarIcon: ({ color, size }) => <Timer color={color} size={size} /> }}
      />
      <Tab.Screen
        name="MoreTab"
        component={MoreScreen}
        options={{ title: "More", tabBarIcon: ({ color, size }) => <Menu color={color} size={size} /> }}
      />
    </Tab.Navigator>
  );
}

function AdminTabs() {
  const { palette } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: palette.surface, borderTopColor: palette.border },
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.muted,
      }}
    >
      <Tab.Screen
        name="AdminDashboardTab"
        component={AdminDashboardScreen}
        options={{ title: "Overview", tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} /> }}
      />
      <Tab.Screen
        name="AdminUsersTab"
        component={AdminUsersScreen}
        options={{ title: "Users", tabBarIcon: ({ color, size }) => <Users color={color} size={size} /> }}
      />
      <Tab.Screen
        name="AdminSupportTab"
        component={AdminSupportScreen}
        options={{ title: "Support", tabBarIcon: ({ color, size }) => <Inbox color={color} size={size} /> }}
      />
      <Tab.Screen
        name="AdminAnnTab"
        component={AdminAnnouncementsScreen}
        options={{ title: "Broadcasts", tabBarIcon: ({ color, size }) => <Megaphone color={color} size={size} /> }}
      />
      <Tab.Screen
        name="AdminMoreTab"
        component={AdminMoreScreen}
        options={{ title: "More", tabBarIcon: ({ color, size }) => <Menu color={color} size={size} /> }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { user, loading } = useAuth();
  const { palette } = useTheme();
  const [splashReady, setSplashReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSplashReady(true), 1450);
    return () => clearTimeout(timer);
  }, []);

  if (loading || !splashReady) {
    return <SplashScreen />;
  }

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: palette.surface },
          headerTintColor: palette.text,
          contentStyle: { backgroundColor: palette.bg },
          animation: "slide_from_right",
        }}
      >
        {!user ? (
          <>
            <Stack.Screen name="Landing" component={LandingScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
          </>
        ) : user.role === "ADMIN" ? (
          <>
            <Stack.Screen name="AdminHome" component={AdminTabs} options={{ headerShown: false }} />
            <Stack.Screen name="AdminEngagement" component={AdminEngagementScreen} options={{ title: "Student Engagement" }} />
            <Stack.Screen name="AdminActivity" component={AdminActivityScreen} options={{ title: "Activity Audit Log" }} />
            <Stack.Screen name="AdminReports" component={AdminReportsScreen} options={{ title: "Platform Reports" }} />
            <Stack.Screen name="AdminNotifications" component={NotificationsScreen} options={{ title: "Admin Notifications" }} />
            <Stack.Screen name="AdminProfileSettings" component={ProfileSettingsScreen} options={{ title: "Profile & Settings" }} />
          </>
        ) : (
          <>
            <Stack.Screen name="StudentHome" component={StudentTabs} options={{ headerShown: false }} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "Notifications" }} />
            <Stack.Screen name="StudentSupport" component={StudentSupportScreen} options={{ title: "Student Support" }} />
            <Stack.Screen name="ProfileSettings" component={ProfileSettingsScreen} options={{ title: "Profile & Settings" }} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
