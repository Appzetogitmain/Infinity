/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ThemeName } from './theme'

type Pictures = Record<'header' | 'login' | 'banner' | 'food' | 'home', number>

/** The pictures with the brand teal in them, repainted for each theme. */
export const pictures: Record<ThemeName, Pictures> = {
  Infinity: {
    header: require('./images/header.jpg'),
    login: require('./images/login.jpg'),
    banner: require('./images/banner.jpg'),
    food: require('./images/banner-food.jpg'),
    home: require('./images/banner-home.jpg'),
  },
  Mobility: {
    header: require('./images/themes/header-mobility.webp'),
    login: require('./images/themes/login-mobility.webp'),
    banner: require('./images/themes/banner-mobility.webp'),
    food: require('./images/themes/banner-food-mobility.webp'),
    home: require('./images/themes/banner-home-mobility.webp'),
  },
  Food: {
    header: require('./images/themes/header-food.webp'),
    login: require('./images/themes/login-food.webp'),
    banner: require('./images/themes/banner-food.webp'),
    food: require('./images/themes/banner-food-food.webp'),
    home: require('./images/themes/banner-home-food.webp'),
  },
  Grocery: {
    header: require('./images/themes/header-grocery.webp'),
    login: require('./images/themes/login-grocery.webp'),
    banner: require('./images/themes/banner-grocery.webp'),
    food: require('./images/themes/banner-food-grocery.webp'),
    home: require('./images/themes/banner-home-grocery.webp'),
  },
  'Home Service': {
    header: require('./images/themes/header-home-service.webp'),
    login: require('./images/themes/login-home-service.webp'),
    banner: require('./images/themes/banner-home-service.webp'),
    food: require('./images/themes/banner-food-home-service.webp'),
    home: require('./images/themes/banner-home-home-service.webp'),
  },
  Repairs: {
    header: require('./images/themes/header-repairs.webp'),
    login: require('./images/themes/login-repairs.webp'),
    banner: require('./images/themes/banner-repairs.webp'),
    food: require('./images/themes/banner-food-repairs.webp'),
    home: require('./images/themes/banner-home-repairs.webp'),
  },
  Healthcare: {
    header: require('./images/themes/header-healthcare.webp'),
    login: require('./images/themes/login-healthcare.webp'),
    banner: require('./images/themes/banner-healthcare.webp'),
    food: require('./images/themes/banner-food-healthcare.webp'),
    home: require('./images/themes/banner-home-healthcare.webp'),
  },
  Fitness: {
    header: require('./images/themes/header-fitness.webp'),
    login: require('./images/themes/login-fitness.webp'),
    banner: require('./images/themes/banner-fitness.webp'),
    food: require('./images/themes/banner-food-fitness.webp'),
    home: require('./images/themes/banner-home-fitness.webp'),
  },
  'Pet Care': {
    header: require('./images/themes/header-pet-care.webp'),
    login: require('./images/themes/login-pet-care.webp'),
    banner: require('./images/themes/banner-pet-care.webp'),
    food: require('./images/themes/banner-food-pet-care.webp'),
    home: require('./images/themes/banner-home-pet-care.webp'),
  },
  Warehousing: {
    header: require('./images/themes/header-warehousing.webp'),
    login: require('./images/themes/login-warehousing.webp'),
    banner: require('./images/themes/banner-warehousing.webp'),
    food: require('./images/themes/banner-food-warehousing.webp'),
    home: require('./images/themes/banner-home-warehousing.webp'),
  },
  B2B: {
    header: require('./images/themes/header-b2b.webp'),
    login: require('./images/themes/login-b2b.webp'),
    banner: require('./images/themes/banner-b2b.webp'),
    food: require('./images/themes/banner-food-b2b.webp'),
    home: require('./images/themes/banner-home-b2b.webp'),
  },
  Beauty: {
    header: require('./images/themes/header-beauty.webp'),
    login: require('./images/themes/login-beauty.webp'),
    banner: require('./images/themes/banner-beauty.webp'),
    food: require('./images/themes/banner-food-beauty.webp'),
    home: require('./images/themes/banner-home-beauty.webp'),
  },
}
