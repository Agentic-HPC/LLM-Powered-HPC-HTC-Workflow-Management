"""
Generates sample datasets used to exercise the platform end-to-end:
  - data/employees.csv  (10,000 rows, 30 HR/payroll/performance columns)
  - data/weather.csv    (10,000 rows, 20 meteorological observation columns)

Run: python scripts/generate_datasets.py
"""
import os
import random
from datetime import date, timedelta

import pandas as pd

random.seed(42)

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
os.makedirs(OUT_DIR, exist_ok=True)

DEPARTMENTS = ["Engineering", "Sales", "Marketing", "HR", "Finance", "Operations", "Support"]
# 20 cities across South Indian states (Andhra Pradesh, Telangana, Karnataka, Tamil Nadu, Kerala)
SOUTH_CITY_META = {
    # Andhra Pradesh
    "Visakhapatnam":      {"lat": 17.6868, "lon": 83.2185, "base_t": 27.8, "amp": 5.5, "base_aqi": 58},
    "Vijayawada":         {"lat": 16.5062, "lon": 80.6480, "base_t": 29.0, "amp": 6.5, "base_aqi": 64},
    "Guntur":             {"lat": 16.3067, "lon": 80.4365, "base_t": 28.8, "amp": 6.4, "base_aqi": 60},
    "Tirupati":           {"lat": 13.6288, "lon": 79.4192, "base_t": 28.0, "amp": 5.8, "base_aqi": 48},
    "Kurnool":            {"lat": 15.8281, "lon": 78.0373, "base_t": 29.2, "amp": 6.8, "base_aqi": 54},
    # Telangana
    "Hyderabad":          {"lat": 17.3850, "lon": 78.4867, "base_t": 27.2, "amp": 6.2, "base_aqi": 74},
    "Warangal":           {"lat": 17.9689, "lon": 79.5941, "base_t": 27.6, "amp": 6.4, "base_aqi": 56},
    "Nizamabad":          {"lat": 18.6725, "lon": 78.0941, "base_t": 27.8, "amp": 6.5, "base_aqi": 52},
    "Khammam":            {"lat": 17.2473, "lon": 80.1514, "base_t": 28.2, "amp": 6.3, "base_aqi": 55},
    # Karnataka
    "Bengaluru":          {"lat": 12.9716, "lon": 77.5946, "base_t": 24.0, "amp": 4.2, "base_aqi": 68},
    "Mysuru":             {"lat": 12.2958, "lon": 76.6394, "base_t": 24.6, "amp": 4.3, "base_aqi": 44},
    "Mangaluru":          {"lat": 12.9141, "lon": 74.8560, "base_t": 27.4, "amp": 3.5, "base_aqi": 46},
    "Hubballi":           {"lat": 15.3647, "lon": 75.1240, "base_t": 26.2, "amp": 5.2, "base_aqi": 52},
    # Tamil Nadu
    "Chennai":            {"lat": 13.0827, "lon": 80.2707, "base_t": 28.8, "amp": 5.0, "base_aqi": 72},
    "Coimbatore":         {"lat": 11.0168, "lon": 76.9558, "base_t": 26.0, "amp": 4.4, "base_aqi": 50},
    "Madurai":            {"lat": 9.9252,  "lon": 78.1198, "base_t": 29.4, "amp": 5.4, "base_aqi": 58},
    "Tiruchirappalli":    {"lat": 10.7905, "lon": 78.7047, "base_t": 29.0, "amp": 5.2, "base_aqi": 54},
    # Kerala
    "Kochi":              {"lat": 9.9312,  "lon": 76.2673, "base_t": 27.6, "amp": 3.2, "base_aqi": 45},
    "Thiruvananthapuram": {"lat": 8.5241,  "lon": 76.9366, "base_t": 27.5, "amp": 3.0, "base_aqi": 40},
    "Kozhikode":          {"lat": 11.2588, "lon": 75.7804, "base_t": 27.4, "amp": 3.3, "base_aqi": 42},
}
LOCATIONS = list(SOUTH_CITY_META.keys())
CITIES = LOCATIONS

FIRST_NAMES = [
    "Aarav", "Aditi", "Alex", "Amelia", "Ananya", "Arjun", "Benjamin", "Charlotte",
    "Chloe", "Daniel", "Deepak", "Diya", "Elena", "Ethan", "Fiona", "Gabriel",
    "Grace", "Hannah", "Harsh", "Isabella", "Ishaan", "Jack", "Kavya", "Liam",
    "Lucas", "Maya", "Meera", "Mia", "Neha", "Noah", "Nikhil", "Olivia",
    "Priya", "Rahul", "Rhea", "Rohan", "Ryan", "Saanvi", "Samuel", "Sara",
    "Siddharth", "Sophia", "Tanvi", "Vikram", "Zara", "Zoe",
]
LAST_NAMES = [
    "Anderson", "Bhat", "Brown", "Chen", "Das", "Davis", "Garcia", "Gupta",
    "Hernandez", "Iyer", "Johnson", "Joshi", "Kapoor", "Khan", "Kim", "Kumar",
    "Lee", "Lopez", "Martinez", "Mehta", "Miller", "Mule", "Nair", "Nguyen",
    "Patel", "Rao", "Reddy", "Rodriguez", "Sharma", "Singh", "Smith", "Taylor",
    "Thomas", "Verma", "Walker", "Wang", "White", "Williams", "Wilson", "Young",
]

GENDERS = ["Male", "Female", "Non-Binary"]
EDUCATION_LEVELS = ["High School", "Bachelor's", "Master's", "PhD"]
EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract"]
MARITAL_STATUSES = ["Single", "Married", "Other"]
JOB_LEVELS = ["Entry", "Junior", "Mid", "Senior", "Manager"]

DESIGNATIONS_BY_DEPT = {
    "Engineering": {
        "Entry": "Associate Software Engineer",
        "Junior": "Software Engineer",
        "Mid": "Senior Software Engineer",
        "Senior": "Staff Engineer",
        "Manager": "Engineering Manager",
    },
    "Sales": {
        "Entry": "Sales Development Rep",
        "Junior": "Account Executive",
        "Mid": "Senior Account Executive",
        "Senior": "Enterprise Sales Lead",
        "Manager": "Sales Manager",
    },
    "Marketing": {
        "Entry": "Marketing Associate",
        "Junior": "Marketing Specialist",
        "Mid": "Growth Strategist",
        "Senior": "Principal Brand Lead",
        "Manager": "Marketing Manager",
    },
    "HR": {
        "Entry": "HR Coordinator",
        "Junior": "HR Generalist",
        "Mid": "Talent Acquisition Partner",
        "Senior": "Senior HR Business Partner",
        "Manager": "HR Manager",
    },
    "Finance": {
        "Entry": "Junior Financial Analyst",
        "Junior": "Financial Analyst",
        "Mid": "Senior Financial Analyst",
        "Senior": "Finance Controller",
        "Manager": "Finance Manager",
    },
    "Operations": {
        "Entry": "Operations Coordinator",
        "Junior": "Operations Analyst",
        "Mid": "Operations Lead",
        "Senior": "Senior Operations Strategist",
        "Manager": "Operations Manager",
    },
    "Support": {
        "Entry": "Support Associate",
        "Junior": "Technical Support Engineer",
        "Mid": "Senior Support Engineer",
        "Senior": "Customer Escalation Lead",
        "Manager": "Support Manager",
    },
}

BASE_SALARY_BY_DEPT = {
    "Engineering": 92000,
    "Finance": 84000,
    "Sales": 70000,
    "Marketing": 68000,
    "Operations": 63000,
    "HR": 60000,
    "Support": 55000,
}

LEVEL_MULTIPLIER = {
    "Entry": 0.68,
    "Junior": 0.85,
    "Mid": 1.08,
    "Senior": 1.38,
    "Manager": 1.65,
}


def generate_employees(n: int = 10000) -> pd.DataFrame:
    rows = []
    start = date(2014, 1, 1)
    ref_date = date(2026, 12, 1)
    join_span_days = (date(2025, 12, 31) - start).days

    # Reserve the first 70 rows (10 per department) as Managers so every employee has a valid manager_id
    dept_managers: dict[str, list[int]] = {d: [] for d in DEPARTMENTS}
    start_id = 1001

    for i in range(n):
        emp_id = start_id + i
        if i < len(DEPARTMENTS) * 10:
            dept = DEPARTMENTS[i % len(DEPARTMENTS)]
            job_level = "Manager"
            dept_managers[dept].append(emp_id)
        else:
            dept = random.choice(DEPARTMENTS)
            job_level = random.choices(JOB_LEVELS, weights=[15, 25, 32, 20, 8], k=1)[0]

        exp_ranges = {
            "Entry": (0, 2),
            "Junior": (1, 4),
            "Mid": (3, 9),
            "Senior": (7, 16),
            "Manager": (8, 24),
        }
        min_exp, max_exp = exp_ranges[job_level]
        experience = random.randint(min_exp, max_exp)
        age = min(65, max(21, experience + random.randint(21, 30)))

        joining_date = start + timedelta(days=random.randint(0, join_span_days))
        tenure_years = max(0, (ref_date - joining_date).days // 365)
        years_in_current_role = min(experience, tenure_years, random.randint(0, max(1, min(experience, tenure_years))))

        if tenure_years < 1:
            promotion_count = 0
        elif tenure_years < 3:
            promotion_count = random.choices([0, 1], weights=[90, 10], k=1)[0]
        elif tenure_years < 6:
            promotion_count = random.choices([0, 1, 2], weights=[75, 20, 5], k=1)[0]
        else:
            promotion_count = random.choices([0, 1, 2, 3, 4], weights=[55, 28, 12, 4, 1], k=1)[0]

        if promotion_count > 0:
            days_since_join = max(30, (ref_date - joining_date).days)
            last_promotion_date = (joining_date + timedelta(days=random.randint(30, days_since_join))).isoformat()
        else:
            last_promotion_date = ""

        salary = round(
            BASE_SALARY_BY_DEPT[dept]
            * LEVEL_MULTIPLIER[job_level]
            * (1.0 + min(experience, 20) * 0.015)
            * random.uniform(0.9, 1.15),
            2,
        )
        monthly_income = round(salary / 12.0, 2)
        performance_rating = random.choices([1, 2, 3, 4, 5], weights=[4, 12, 38, 32, 14], k=1)[0]
        bonus = round(salary * (0.04 + performance_rating * 0.025) * random.uniform(0.85, 1.15), 2)

        overtime_hours = round(random.uniform(0.0, 40.0), 1)
        job_satisfaction = random.choices([1, 2, 3, 4, 5], weights=[8, 14, 30, 32, 16], k=1)[0]
        work_life_balance = random.choices([1, 2, 3, 4, 5], weights=[8, 16, 32, 30, 14], k=1)[0]

        attrition_risk = 0.08 + (0.14 if job_satisfaction <= 2 else 0.0) + (0.08 if overtime_hours > 25 else 0.0)
        attrition = "Yes" if random.random() < attrition_risk else "No"

        if job_level == "Manager":
            manager_id = dept_managers[dept][0]
        else:
            manager_id = random.choice(dept_managers[dept])

        rows.append({
            "employee_id": emp_id,
            "employee_name": f"{random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}",
            "age": age,
            "gender": random.choices(GENDERS, weights=[49, 48, 3], k=1)[0],
            "department": dept,
            "designation": DESIGNATIONS_BY_DEPT[dept][job_level],
            "salary": salary,
            "experience": experience,
            "location": random.choice(LOCATIONS),
            "joining_date": joining_date.isoformat(),
            "performance_rating": performance_rating,
            "attendance": round(random.uniform(75.0, 100.0), 2),
            "attrition": attrition,
            "education_level": random.choices(EDUCATION_LEVELS, weights=[10, 52, 30, 8], k=1)[0],
            "employment_type": random.choices(EMPLOYMENT_TYPES, weights=[78, 12, 10], k=1)[0],
            "marital_status": random.choices(MARITAL_STATUSES, weights=[42, 50, 8], k=1)[0],
            "job_level": job_level,
            "promotion_count": promotion_count,
            "last_promotion_date": last_promotion_date,
            "training_hours": random.randint(4, 160),
            "overtime_hours": overtime_hours,
            "job_satisfaction": job_satisfaction,
            "work_life_balance": work_life_balance,
            "projects_completed": random.randint(1, max(2, 2 + experience * 2)),
            "sick_leaves": random.randint(0, 18),
            "remote_work": random.choices(["Yes", "No"], weights=[45, 55], k=1)[0],
            "bonus": bonus,
            "monthly_income": monthly_income,
            "years_in_current_role": years_in_current_role,
            "manager_id": manager_id,
        })
    return pd.DataFrame(rows)


def generate_weather(n: int = 10000) -> pd.DataFrame:
    """Generate 10,000 weather observation rows across 20 random South Indian state cities."""
    location_meta = SOUTH_CITY_META
    city_names = list(location_meta.keys())
    obs_times = ["06:00:00", "09:00:00", "12:00:00", "15:00:00", "18:00:00", "21:00:00"]
    rows = []
    end = date(2026, 12, 17)
    total_days = 1250
    obs_per_day = max(1, n // total_days)
    weather_id = 1001

    for offset in range(total_days - 1, -1, -1):
        d = end - timedelta(days=offset)
        day_frac = (d.timetuple().tm_yday / 365.0) - 0.5  # warmer Mar-May / mid-year
        seasonal_factor = 1.0 - 4.0 * (day_frac ** 2)

        # Pick 8 random cities from the 20 South Indian cities for each day
        daily_cities = random.sample(city_names, k=min(obs_per_day, len(city_names)))
        for loc in daily_cities:
            meta = location_meta[loc]
            obs_time = random.choice(obs_times)
            diurnal = 2.0 if obs_time in ("12:00:00", "15:00:00") else (-1.8 if obs_time in ("06:00:00", "21:00:00") else 0.3)
            temp = round(meta["base_t"] + meta["amp"] * (seasonal_factor - 0.5) + diurnal + random.uniform(-3.5, 3.8), 1)

            cond = random.choices(
                ["Sunny", "Partly Cloudy", "Cloudy", "Rainy", "Stormy", "Foggy"],
                weights=[32, 26, 18, 13, 6, 5],
                k=1,
            )[0]

            if cond == "Sunny":
                humidity = round(random.uniform(25.0, 58.0), 1)
                cloud_cover = round(random.uniform(0.0, 20.0), 1)
                precip = 0.0
                pressure = round(random.uniform(1013.0, 1030.0), 1)
                wind_speed = round(random.uniform(3.0, 20.0), 1)
                visibility = round(random.uniform(15.0, 25.0), 1)
                uv_index = random.randint(5, 11) if obs_time in ("09:00:00", "12:00:00", "15:00:00") else random.randint(0, 3)
            elif cond == "Partly Cloudy":
                humidity = round(random.uniform(40.0, 70.0), 1)
                cloud_cover = round(random.uniform(21.0, 55.0), 1)
                precip = 0.0
                pressure = round(random.uniform(1008.0, 1024.0), 1)
                wind_speed = round(random.uniform(5.0, 26.0), 1)
                visibility = round(random.uniform(12.0, 22.0), 1)
                uv_index = random.randint(3, 8) if obs_time in ("09:00:00", "12:00:00", "15:00:00") else random.randint(0, 2)
            elif cond == "Cloudy":
                humidity = round(random.uniform(55.0, 82.0), 1)
                cloud_cover = round(random.uniform(60.0, 95.0), 1)
                precip = round(random.uniform(0.0, 1.5), 1)
                pressure = round(random.uniform(1002.0, 1018.0), 1)
                wind_speed = round(random.uniform(6.0, 30.0), 1)
                visibility = round(random.uniform(8.0, 16.0), 1)
                uv_index = random.randint(1, 5)
            elif cond == "Rainy":
                humidity = round(random.uniform(72.0, 95.0), 1)
                cloud_cover = round(random.uniform(75.0, 100.0), 1)
                precip = round(random.uniform(2.0, 28.0), 1)
                pressure = round(random.uniform(995.0, 1012.0), 1)
                wind_speed = round(random.uniform(10.0, 42.0), 1)
                visibility = round(random.uniform(3.5, 11.0), 1)
                uv_index = random.randint(0, 3)
            elif cond == "Stormy":
                humidity = round(random.uniform(78.0, 98.0), 1)
                cloud_cover = round(random.uniform(85.0, 100.0), 1)
                precip = round(random.uniform(15.0, 68.0), 1)
                pressure = round(random.uniform(982.0, 1003.0), 1)
                wind_speed = round(random.uniform(35.0, 85.0), 1)
                visibility = round(random.uniform(1.0, 6.0), 1)
                uv_index = random.randint(0, 2)
            else:  # Foggy
                humidity = round(random.uniform(85.0, 99.0), 1)
                cloud_cover = round(random.uniform(65.0, 95.0), 1)
                precip = round(random.uniform(0.0, 2.0), 1)
                pressure = round(random.uniform(1008.0, 1022.0), 1)
                wind_speed = round(random.uniform(1.0, 10.0), 1)
                visibility = round(random.uniform(0.5, 3.5), 1)
                uv_index = random.randint(0, 2)

            feels_like = round(temp + (humidity - 50.0) * 0.05 - (wind_speed * 0.08), 1)
            dew_point = round(temp - ((100.0 - humidity) / 5.0), 1)
            aqi = max(12, min(280, int(random.gauss(meta["base_aqi"], 18) + (15 if wind_speed < 8 else -8))))
            is_extreme = (
                "Yes"
                if (cond == "Stormy" or temp >= 36.0 or temp <= -3.0 or wind_speed >= 55.0 or precip >= 30.0)
                else "No"
            )

            rows.append({
                "weather_id": weather_id,
                "date": d.isoformat(),
                "time": obs_time,
                "location": loc,
                "latitude": round(meta["lat"] + random.uniform(-0.02, 0.02), 4),
                "longitude": round(meta["lon"] + random.uniform(-0.02, 0.02), 4),
                "temperature": temp,
                "feels_like": feels_like,
                "humidity": humidity,
                "pressure": pressure,
                "wind_speed": wind_speed,
                "wind_direction": random.randint(0, 359),
                "precipitation": precip,
                "cloud_cover": cloud_cover,
                "visibility": visibility,
                "uv_index": uv_index,
                "dew_point": dew_point,
                "weather_condition": cond,
                "air_quality_index": aqi,
                "is_extreme_weather": is_extreme,
            })
            weather_id += 1

    return pd.DataFrame(rows)


def main():
    employees = generate_employees()
    employees_path = os.path.join(OUT_DIR, "employees.csv")
    employees.to_csv(employees_path, index=False)
    print(f"Wrote {len(employees)} rows -> {employees_path}")

    weather = generate_weather()
    weather_path = os.path.join(OUT_DIR, "weather.csv")
    weather.to_csv(weather_path, index=False)
    print(f"Wrote {len(weather)} rows -> {weather_path}")


if __name__ == "__main__":
    main()
