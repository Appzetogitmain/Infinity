/** A string is a paragraph and a list is a set of bullet points. */
export type LegalPage = {
  title: string
  summary: string
  sections: { title: string; text: (string | string[])[] }[]
}

// TODO: this is a draft based on the client's scope of work, not legal advice. Before release the
// client's lawyer must approve it and add the company's legal name, address, grievance officer,
// refund times and court. Then replace this label with the date it starts to apply.
export const legalStatus = 'Draft, December 2026'

export const terms: LegalPage = {
  title: 'Terms & Conditions',
  summary: 'The rules for booking services, ordering products and paying on Infinity.',
  sections: [
    {
      title: 'Accepting these terms',
      text: [
        'These terms are an agreement between you and Infinity. By making an account or using the app, you accept them together with our Privacy Policy.',
        'If you do not agree with them, please do not use the app.',
        'Some services have extra rules, for example for rides, medicines or rentals. We show those rules before you book. If they differ from these terms, the extra rules apply to that service.',
      ],
    },
    {
      title: 'Who can use Infinity',
      text: [
        'You must be at least 18 years old to make an account. Someone younger may use a service only with a parent or guardian, who is responsible for the booking.',
        'If you use Infinity for a business, you confirm that you are allowed to act for that business.',
      ],
    },
    {
      title: 'Your account',
      text: [
        'You log in with your mobile number and a one-time password (OTP).',
        [
          'Give your correct name and a mobile number that belongs to you.',
          'Keep your phone and your OTP safe. Do not share the OTP with anyone.',
          'You are responsible for bookings made from your account.',
          'Tell us immediately if you lose your phone or think someone else is using your account.',
        ],
      ],
    },
    {
      title: 'How Infinity works',
      text: [
        'Infinity is a platform. It connects you with restaurants, shops, drivers, professionals and other partners.',
        'Unless we say otherwise, the partner provides the service or sells the product to you, and is responsible for its quality, safety and legality. We help you find partners, book, pay and get support.',
        'We check the documents of partners before they join. This check is not a guarantee of their work.',
      ],
    },
    {
      title: 'Bookings and orders',
      text: [
        [
          'A booking is a request until the partner or Infinity confirms it.',
          'Check the address, date, time and items before you confirm.',
          'Please be reachable at the time of the service or delivery.',
          'A partner may refuse or cancel, for example when an item is out of stock or an address cannot be reached.',
        ],
        'Arrival and delivery times are estimates. Traffic, weather and demand can change them.',
      ],
    },
    {
      title: 'Prices and payments',
      text: [
        'Before you confirm, we show the price with taxes, delivery charges and platform fees that apply.',
        [
          'Some prices are estimates, such as a repair that needs an inspection. The partner must ask for your approval before the price changes.',
          'Online payments are handled by a licensed payment company.',
          'Where cash is offered, pay only the amount shown in the app.',
          'You can get an invoice for every completed order.',
        ],
      ],
    },
    {
      title: 'Cancellations and refunds',
      text: [
        'You can cancel a booking from the app until the point shown for that service. A cancellation charge may apply when the partner has already started, and we show it before you confirm the cancellation.',
        'You can ask for a refund when:',
        [
          'you paid but the service or order was not provided',
          'an item is missing, wrong or damaged',
          'you were charged twice or charged the wrong amount',
        ],
        'Approved refunds go back to the way you paid or, if you choose, to your Infinity Wallet. Your bank may need some extra days to show the money.',
      ],
    },
    {
      title: 'Infinity Wallet',
      text: [
        [
          'You can use wallet money only to pay for services on Infinity.',
          'The wallet is not a bank account and earns no interest.',
          'Adding money may have limits, and we may need to check your identity first.',
          'Cashback and promotional money can have an end date, which we show with it.',
        ],
      ],
    },
    {
      title: 'Coupons and rewards',
      text: [
        'Every coupon, offer and reward has its own conditions, such as a minimum order, a city or an end date. They cannot be exchanged for cash.',
        'We may cancel a benefit that was obtained by misuse, for example with several accounts of the same person.',
      ],
    },
    {
      title: 'Rides and deliveries',
      text: [
        [
          'Check the vehicle number and the driver before the ride starts.',
          'Wear a seat belt or helmet and follow the traffic rules.',
          'Do not send or carry anything illegal or dangerous.',
          'Treat drivers and delivery partners with respect.',
        ],
        'You may have to pay for damage that you cause to a vehicle.',
      ],
    },
    {
      title: 'Healthcare and other regulated services',
      text: [
        'Doctors, clinics, pharmacies, insurance companies and other licensed partners are responsible for their own advice and services. Infinity does not give medical, legal or financial advice.',
        'Some items and services need a valid prescription, an identity check or another document.',
        'Do not use Infinity in a medical emergency. Call 112 or go to the nearest hospital.',
      ],
    },
    {
      title: 'Using Infinity fairly',
      text: [
        'You agree not to:',
        [
          'make false bookings, or use false names or documents',
          'threaten, harass or discriminate against anyone',
          'use the app for anything illegal',
          'copy data from the app, disturb it or try to break its security',
          'avoid our fees by moving a booking outside the app',
        ],
      ],
    },
    {
      title: 'Ratings, reviews and uploads',
      text: [
        'Reviews must be honest and about a service you really used. Do not post insults, private details of others or advertising.',
        'You keep the rights to what you write and upload. You allow us to show and use it to run Infinity. We may remove content that breaks these terms.',
      ],
    },
    {
      title: 'Our brand and content',
      text: [
        'The Infinity name, logo, design and software belong to Infinity or its licensors. You may use the app for yourself, but you may not copy, sell or change it.',
      ],
    },
    {
      title: 'Availability of the app',
      text: [
        'Not every service is available in every city. We may add, change or stop services.',
        'We work to keep the app running, but it can be unavailable because of maintenance, network problems or events we cannot control.',
      ],
    },
    {
      title: 'Our responsibility',
      text: [
        'We are responsible for running the platform with reasonable care. As far as the law allows, we are not responsible for what a partner does or fails to do, or for losses that nobody could reasonably expect.',
        'Nothing in these terms takes away the rights that consumer law gives you.',
      ],
    },
    {
      title: 'Pausing or closing an account',
      text: [
        'You can stop using Infinity at any time and ask us to close your account.',
        'We may pause or close an account that breaks these terms, is used for fraud or puts others in danger. Where we can, we tell you the reason. Payments for services you already used remain due.',
      ],
    },
    {
      title: 'Changes to these terms',
      text: [
        'We may update these terms when our services or the law change. We tell you in the app about important changes before they start. If you continue to use Infinity after that, the new terms apply.',
      ],
    },
    {
      title: 'Law and complaints',
      text: [
        'Indian law applies to these terms.',
        'If something goes wrong, please contact us first through Help & support in your profile. You can also use the consumer complaint options that Indian law gives you.',
      ],
    },
  ],
}

export const privacy: LegalPage = {
  title: 'Privacy Policy',
  summary: 'What we know about you, why we need it and what you can decide.',
  sections: [
    {
      title: 'What this policy covers',
      text: [
        'This policy explains how Infinity handles personal data in the customer app. Personal data is any information that can identify you, such as your name or mobile number.',
        'Partners who receive your details for a booking must also protect them.',
      ],
    },
    {
      title: 'Information you give us',
      text: [
        [
          'Account: your name and mobile number, and your photo, email, date of birth and gender if you add them.',
          'Bookings: addresses, dates, items and instructions.',
          'Documents and photos you upload, such as a picture of a broken appliance.',
          'Messages to support, ratings and reviews.',
        ],
        'You can choose not to give some details, but then a service may not work.',
      ],
    },
    {
      title: 'Information from your phone',
      text: [
        [
          'Location, only if you allow it, to find services near you and to follow a ride or delivery.',
          'Device details, such as the phone model, Android or iOS version and app version.',
          'How the app is used and the errors that happen, so that we can fix them.',
        ],
        'Voice search uses the voice service of your phone, for example from Google. We receive only the words it recognised, not the recording. That service has its own privacy policy.',
      ],
    },
    {
      title: 'Health and identity details',
      text: [
        'Some services need sensitive information, such as a prescription, health details or an identity document.',
        [
          'We ask for it only when that service needs it.',
          'We share it only with the partner who provides that service.',
          'Only staff who need it for their work can open it, and we record who did.',
        ],
      ],
    },
    {
      title: 'How we use your data',
      text: [
        [
          'To log you in and keep your account safe.',
          'To take, deliver and follow your bookings.',
          'To handle payments, refunds and invoices.',
          'To answer your questions and solve complaints.',
          'To prevent fraud and misuse.',
          'To improve the app and show services that fit you.',
          'To follow the law.',
        ],
      ],
    },
    {
      title: 'Payments',
      text: [
        'A licensed payment company handles online payments. Your full card number, CVV, UPI PIN and bank password stay with that company or your bank.',
        'We receive only what we need for your order, such as the amount, the payment status and a reference number.',
      ],
    },
    {
      title: 'Who receives your data',
      text: [
        [
          'The partner for your booking, such as a driver, restaurant or doctor. They see details like your name, address and what you booked.',
          'Companies that work for us, for maps, SMS, payments, notifications and storage. They may use the data only for that work.',
          'Courts, police or other authorities, when the law requires it.',
          'A new owner, if Infinity or a part of it is sold. This policy then continues to protect your data.',
        ],
      ],
    },
    {
      title: 'How we protect your data',
      text: [
        [
          'The connection between the app and our servers is encrypted.',
          'Staff can open only the data they need for their role.',
          'We keep records of access to sensitive data.',
        ],
        'No system is completely safe. If a data breach affects you, we tell you and the authorities as the law requires.',
      ],
    },
    {
      title: 'How long we keep it',
      text: [
        'We keep your data while you have an account and as long as we need it for the reasons in this policy.',
        'Some records, such as invoices, must be kept longer because of tax and other laws. After that we delete them or remove everything that identifies you.',
        'When you log out, the app removes your name and mobile number from this phone.',
      ],
    },
    {
      title: 'Your choices and rights',
      text: [
        'Indian law, including the Digital Personal Data Protection Act, 2023, gives you rights over your data. You can ask us to:',
        [
          'show you the data we have about you',
          'correct or complete it',
          'delete it, when we no longer have to keep it',
          'stop using data that you allowed us to use before',
          'accept another person to act for you if you die or cannot act yourself',
        ],
        'You can change your name yourself with Edit profile. For everything else, use Help & support. If our answer does not help, you can complain to the Data Protection Board of India.',
      ],
    },
    {
      title: 'Phone permissions',
      text: [
        'The app asks before it uses protected parts of your phone, such as your location, camera or notifications. You can change your answer at any time under App permissions in your profile.',
      ],
    },
    {
      title: 'Messages from us',
      text: [
        'We send messages that you need, such as an OTP, a booking confirmation or a refund update.',
        'Offers and news are optional, and you can turn them off.',
      ],
    },
    {
      title: 'Children',
      text: [
        'Accounts are for people of 18 years and older. When a service is for a child, such as a doctor visit, a parent or guardian must book it and agree to the use of the child’s data.',
        'If you think a child has made an account, tell us and we will delete it.',
      ],
    },
    {
      title: 'Other apps and websites',
      text: [
        'Infinity can open other apps or websites, such as maps or a payment page. Their own privacy policies apply there.',
      ],
    },
    {
      title: 'Changes and contact',
      text: [
        'We may update this policy. We tell you in the app about important changes before they start.',
        'For questions about your privacy, contact us through Help & support in your profile.',
      ],
    },
  ],
}
