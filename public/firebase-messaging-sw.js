importScripts('https://www.gstatic.com/firebasejs/10.11.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.11.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyAg0upcjudxM5jQYYqg_B_SvVEKwN9hhvg",
  authDomain: "gen-lang-client-0189104497.firebaseapp.com",
  projectId: "gen-lang-client-0189104497",
  storageBucket: "gen-lang-client-0189104497.firebasestorage.app",
  messagingSenderId: "192474270716",
  appId: "1:192474270716:web:5a0e1b595463902780c079"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: '/firebase-logo.png'
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
