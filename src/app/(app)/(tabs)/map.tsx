import Slider from '@react-native-community/slider';
import * as Location from 'expo-location';
import { router, useNavigation } from 'expo-router';
import type { BottomTabNavigationProp } from 'expo-router/js-tabs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker, type Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { EventIcon } from '@/components/events/event-icon';
import { Button, IconButton } from '@/components/ui/button';
import { Mascot } from '@/components/mascot/mascot';
import { getReviewLocation } from '@/data/api';
import { EVENT_RADIUS_KM } from '@/data/constants';
import { FIX_TIMEOUT_MS } from '@/hooks/use-foreground-location';
import { errorMessage } from '@/lib/error-message';
import { eventCategory } from '@/lib/event-category';
import { loadEvents, setEventRadius, useStore } from '@/state/store';
import { useTheme } from '@/theme';

// Where the map starts, until we know where the user is. Events are only ever listed around the
// user's own position, which the server holds, so this place never loads any.
const DEFAULT_REGION: Region = { latitude: 49.2827, longitude: -123.1207, latitudeDelta: 0.04, longitudeDelta: 0.04 };

// A position the phone already knows is good enough if it is at most this old.
const RECENT_POSITION_MS = 2 * 60 * 1000;

// About this many km per degree of latitude.
const KM_PER_DEGREE = 111;

const PIN_ICON_SIZE = 24;
const PIN_PADDING = 4;

// Where the map is with the user's location:
// checking    - still asking the phone
// found       - centred on the user
// denied      - the user said no (askAgain: whether the phone will show the prompt again)
// unavailable - allowed, but the phone couldn't get a fix in time
type LocationState =
  | { status: 'checking' }
  | { status: 'found' }
  | { status: 'denied'; askAgain: boolean }
  | { status: 'unavailable' };

// lastKnown: whatever position the phone last knew, however old, when it has no recent one.
type FindResult =
  | { status: 'found'; latitude: number; longitude: number; review?: boolean }
  | { status: 'denied'; askAgain: boolean }
  | { status: 'unavailable'; lastKnown?: { latitude: number; longitude: number } };

/**
 * Finds the user. Asks for "while using the app" permission only when they haven't decided yet,
 * then uses a recent position the phone already has, or else asks for a fresh fix. If that fails
 * too, the user counts as unavailable, with whatever position the phone last knew, however old:
 * good enough to centre the map, but never sent to the server, which would then hold it as where
 * the user is. Never throws: a phone that can't answer (location services off, say) counts as
 * unavailable.
 */
async function findUser(): Promise<FindResult> {
  let permission;
  try {
    permission = await Location.getForegroundPermissionsAsync();
    if (permission.status === 'undetermined') {
      permission = await Location.requestForegroundPermissionsAsync();
    }
  } catch {
    return { status: 'unavailable' };
  }
  if (permission.status !== 'granted') {
    return { status: 'denied', askAgain: permission.canAskAgain };
  }
  const review = await getReviewLocation().catch(() => null);
  if (review) return { status: 'found', ...review, review: true };

  const recent = await Location.getLastKnownPositionAsync({ maxAge: RECENT_POSITION_MS }).catch(() => null);
  if (recent) {
    return { status: 'found', latitude: recent.coords.latitude, longitude: recent.coords.longitude };
  }
  // Indoors a fresh fix can take a while; whichever finishes first wins, the fix or the timeout.
  const currentPosition = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS));
  const current = await Promise.race([currentPosition, timeout]).catch(() => null);
  if (current) {
    return { status: 'found', latitude: current.coords.latitude, longitude: current.coords.longitude };
  }
  const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null);
  if (lastKnown) {
    return {
      status: 'unavailable',
      lastKnown: { latitude: lastKnown.coords.latitude, longitude: lastKnown.coords.longitude },
    };
  }
  return { status: 'unavailable' };
}

/** A map region centred on a point that just fits a circle of `km` around it. */
function regionAround(center: { latitude: number; longitude: number }, km: number): Region {
  // The circle's width plus a little room at the edges.
  const delta = ((km * 2) / KM_PER_DEGREE) * 1.2;
  // A degree of longitude gets shorter away from the equator, so it takes more of them.
  const longitudeDelta = delta / Math.cos((center.latitude * Math.PI) / 180);
  return { latitude: center.latitude, longitude: center.longitude, latitudeDelta: delta, longitudeDelta };
}

/** Events on a map. Pins are events at places their hosts chose, never anyone's live location. */
export default function EventsMap() {
  const { colors, layout, radius, spacing, elevation } = useTheme();
  const events = useStore((state) => state.events);
  const loadedKm = useStore((state) => state.eventsRadiusKm);
  const radiusKm = useStore((state) => state.eventRadiusKm);
  const navigation = useNavigation<BottomTabNavigationProp<{ map: undefined }>>();
  const map = useRef<MapView>(null);
  const [reviewSpace, setReviewSpace] = useState(false);
  const [region, setRegion] = useState<Region>(DEFAULT_REGION);
  const [location, setLocation] = useState<LocationState>({ status: 'checking' });
  // Where events are loaded around: the user once found.
  const [eventsCenter, setEventsCenter] = useState({
    latitude: DEFAULT_REGION.latitude,
    longitude: DEFAULT_REGION.longitude,
  });
  // The distance shown while the slider is being dragged; null when not dragging.
  const [draggedKm, setDraggedKm] = useState<number | null>(null);
  // Where the map was last asked to centre on the user. A move asked for before the map is
  // ready is ignored, so onMapReady makes it again.
  const userRegion = useRef<Region | null>(null);
  // Read when the app comes back to the front: only then is it worth asking the phone again.
  const wasDenied = useRef(false);
  // Why the pins couldn't be loaded (offline, or the server refused the position); null when they were.
  const [loadProblem, setLoadProblem] = useState<string | null>(null);

  // Loads the pins; if that fails, the map keeps the ones it has and says why.
  const showEvents = useCallback((load: Promise<void>) => {
    load.then(
      () => setLoadProblem(null),
      (error) => setLoadProblem(errorMessage(error, "Events couldn't be loaded. Try again.")),
    );
  }, []);

  const onMapReady = () => {
    if (userRegion.current) map.current?.animateToRegion(userRegion.current, 400);
  };

  // Centres the map on the user when we found them, and loads the events there. A position the
  // phone last knew, however old, only centres the map.
  const showResult = useCallback(
    (result: FindResult) => {
      wasDenied.current = result.status === 'denied';
      setReviewSpace(result.status === 'found' && result.review === true);
      if (result.status === 'found') {
        const here = { ...DEFAULT_REGION, latitude: result.latitude, longitude: result.longitude };
        setLocation({ status: 'found' });
        setRegion(here);
        setEventsCenter({ latitude: here.latitude, longitude: here.longitude });
        userRegion.current = here;
        map.current?.animateToRegion(here, 400);
        showEvents(loadEvents(here));
        return;
      }
      if (result.status === 'unavailable' && result.lastKnown) {
        const there = { ...DEFAULT_REGION, ...result.lastKnown };
        setRegion(there);
        userRegion.current = there;
        map.current?.animateToRegion(there, 400);
      }
      setLocation(result);
    },
    [showEvents],
  );

  // The map stays usable while this runs.
  const centreOnUser = async () => {
    const result = await findUser();
    showResult(result);
  };

  // On open, and every time the Map tab is pressed: find the user and centre on them. Coming back
  // from an event leaves the map where it was. findUser only shows the permission prompt the
  // first time, so someone who said no isn't asked again and again.
  useEffect(() => {
    let cancelled = false;
    const find = () => {
      findUser().then((result) => {
        if (!cancelled) showResult(result);
      });
    };
    find();
    const unsubscribe = navigation.addListener('tabPress', find);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [navigation, showResult]);

  // Letting go of the slider: remember the distance, reload the pins and fit the map to it.
  const changeRadius = (km: number) => {
    setDraggedKm(null);
    map.current?.animateToRegion(regionAround(eventsCenter, km), 400);
    showEvents(setEventRadius(km));
  };

  // Coming back from the phone's Settings after turning location on: try again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && wasDenied.current) {
        findUser().then(showResult);
      }
    });
    return () => subscription.remove();
  }, [showResult]);

  // "Turn on location": ask again if the phone still allows it, otherwise open Settings.
  const turnOnLocation = async () => {
    if (location.status === 'denied' && !location.askAgain) {
      Linking.openSettings();
      return;
    }
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status === 'granted') {
      centreOnUser();
    } else {
      showResult({ status: 'denied', askAgain: permission.canAskAgain });
    }
  };

  // A short note under the banner when we couldn't centre on the user or load the pins.
  let locationPrompt = null;
  if (location.status === 'found' && loadProblem !== null) {
    locationPrompt = (
      <View style={[styles.prompt, { gap: spacing.sm, marginTop: spacing.sm }]}>
        <AppText variant="caption" color="textSecondary">
          {loadProblem}
        </AppText>
        <Button label="Try again" variant="secondary" size="compact" onPress={centreOnUser} />
      </View>
    );
  } else if (location.status === 'denied') {
    locationPrompt = (
      <View style={[styles.prompt, { gap: spacing.sm, marginTop: spacing.sm }]}>
        <AppText variant="caption" color="textSecondary">
          Turn on location to see the events near you.
        </AppText>
        <Button label="Turn on location" variant="secondary" size="compact" onPress={turnOnLocation} />
      </View>
    );
  } else if (location.status === 'unavailable') {
    locationPrompt = (
      <View style={[styles.prompt, { gap: spacing.sm, marginTop: spacing.sm }]}>
        <AppText variant="caption" color="textSecondary">
          We couldn't find your location just now.
        </AppText>
        <Button label="Try again" variant="secondary" size="compact" onPress={centreOnUser} />
      </View>
    );
  }

  let shownKm = radiusKm;
  if (draggedKm !== null) {
    shownKm = draggedKm;
  }

  // Nothing in range: the cat looks around, and says so. Hidden while the slider moves.
  let noEventsNote = null;
  if (loadedKm === radiusKm && events.length === 0 && draggedKm === null) {
    noEventsNote = (
      <View
        accessible
        accessibilityLabel={`No events within ${loadedKm} km yet. Widen the distance, or start one yourself.`}
        style={[
          styles.note,
          elevation.floating,
          {
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
            paddingVertical: spacing.sm,
            paddingLeft: spacing.sm,
            paddingRight: spacing.lg,
            gap: spacing.sm,
          },
        ]}>
        <Mascot pose="searching" size={64} />
        <View style={[styles.flex, { gap: spacing.xxs }]}>
          <AppText variant="bodyStrong">{`No events within ${loadedKm} km yet`}</AppText>
          <AppText variant="caption" color="textSecondary">
            Widen the distance, or start one yourself.
          </AppText>
        </View>
      </View>
    );
  }

  // A double tap on a pin, or a long-press right after one, opens one screen, not two.
  const opening = useRef(false);
  const openOnce = (open: () => void) => {
    if (opening.current) return;
    opening.current = true;
    setTimeout(() => {
      opening.current = false;
    }, 800);
    open();
  };

  const createAt = (latitude: number, longitude: number) =>
    openOnce(() =>
      router.push({ pathname: '/event/new', params: { lat: String(latitude), lng: String(longitude) } }),
    );

  return (
    <View style={styles.flex}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={DEFAULT_REGION}
        showsUserLocation={location.status === 'found' && !reviewSpace}
        onMapReady={onMapReady}
        onRegionChangeComplete={setRegion}
        onLongPress={(event) => {
          const { latitude, longitude } = event.nativeEvent.coordinate;
          createAt(latitude, longitude);
        }}>
        {/* The area the distance filter covers. */}
        <Circle
          center={eventsCenter}
          radius={shownKm * 1000}
          strokeColor={colors.green}
          strokeWidth={1.5}
          fillColor={`${colors.green}14`}
        />
        {events.map((event) => {
          // Events you've joined get a filled green pin, with a light badge so the icon still shows.
          let pinColor = colors.surface;
          let pinTextColor = colors.textPrimary;
          let iconTone: 'solid' | 'inverse' = 'solid';
          if (event.joined) {
            pinColor = colors.green;
            pinTextColor = colors.onGreen;
            iconTone = 'inverse';
          }
          return (
            <Marker
              key={event.id}
              coordinate={{ latitude: event.latitude, longitude: event.longitude }}
              onPress={() => openOnce(() => router.push({ pathname: '/event/[id]', params: { id: event.id } }))}
              accessibilityLabel={`${eventCategory(event.emoji).name}: ${event.title}, ${event.memberCount} going`}
              tracksViewChanges={false}>
              <View style={[styles.pin, elevation.card, { backgroundColor: pinColor, borderColor: colors.green }]}>
                <EventIcon value={event.emoji} size={PIN_ICON_SIZE} tone={iconTone} />
                <AppText
                  variant="caption"
                  numberOfLines={1}
                  style={{ color: pinTextColor, fontWeight: '700', maxWidth: 140 }}>
                  {event.title}
                </AppText>
              </View>
            </Marker>
          );
        })}
      </MapView>

      <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.overlay}>
        <View
          style={[
            styles.banner,
            elevation.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.lg,
              marginHorizontal: layout.screenPadding,
              marginTop: spacing.sm,
              paddingVertical: spacing.md,
              paddingHorizontal: spacing.lg,
              gap: spacing.xxs,
            },
          ]}>
          <AppText variant="bodyStrong">Events near you</AppText>
          <AppText variant="caption" color="textSecondary">
            Long-press the map to create one. Pins show events, never where people are.
          </AppText>
          <View style={[styles.radiusRow, { marginTop: spacing.sm }]}>
            <AppText variant="caption" color="textSecondary">
              Show events within
            </AppText>
            <AppText variant="bodyStrong" color="greenText" style={styles.radiusValue}>
              {shownKm} km
            </AppText>
          </View>
          <Slider
            minimumValue={EVENT_RADIUS_KM.min}
            maximumValue={EVENT_RADIUS_KM.max}
            step={1}
            value={radiusKm}
            onValueChange={setDraggedKm}
            onSlidingComplete={changeRadius}
            minimumTrackTintColor={colors.green}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.green}
            accessibilityLabel="Distance for events"
            accessibilityValue={{ text: `${shownKm} km` }}
            style={styles.slider}
          />
          {locationPrompt}
        </View>
      </SafeAreaView>

      <View
        pointerEvents="box-none"
        style={[styles.bottom, { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.lg, gap: spacing.md }]}>
        {noEventsNote}
        {location.status === 'found' && (
          <View style={[styles.recentre, elevation.floating, { borderRadius: layout.touchTarget / 2 }]}>
            <IconButton icon="locate" label="Centre the map on me" onPress={centreOnUser} />
          </View>
        )}
        <Button
          label="Create event here"
          icon="add-circle-outline"
          onPress={() => createAt(region.latitude, region.longitude)}
          style={elevation.floating}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0 },
  banner: { borderWidth: StyleSheet.hairlineWidth },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  prompt: { alignItems: 'flex-start' },
  radiusRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  radiusValue: { fontVariant: ['tabular-nums'] },
  slider: { height: 40 },
  recentre: { alignSelf: 'flex-end' },
  note: { flexDirection: 'row', alignItems: 'center' },
  // The pin's corners follow the badge's corners, the badge inset by the pin's padding.
  pin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: PIN_PADDING,
    paddingRight: 10,
    paddingVertical: PIN_PADDING,
    borderRadius: Math.round(PIN_ICON_SIZE * 0.3) + PIN_PADDING,
    borderWidth: 1.5,
  },
});
