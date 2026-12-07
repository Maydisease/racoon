use serde::{Deserialize, Serialize};
use reqwest;
use crate::model;

#[derive(Serialize, Deserialize, Debug)]
pub enum HolidayInfoStatus {
    Work = 0,
    Weekend = 1,
    Overtime = 2,
    Holiday = 3,
}

pub type HolidayResponse = Vec<model::holiday::HolidayItem>;

#[tokio::main]
pub async fn get_holiday(year: String) -> Result<(), reqwest::Error> {
    let url = format!("https://api.haoshenqi.top/holiday?date={}", year);
    let response = reqwest::get(url).await?;
    let holiday_data: HolidayResponse = response.json().await.expect("json 解析失败");
    let mut holiday_data_clone = holiday_data.clone();

    let mut find_exist_date_list: Vec<String> = vec![];
    for holiday in holiday_data {
        find_exist_date_list.push(holiday.date);
    }

    let response = model::holiday::batch_query_items(find_exist_date_list);

    if response.is_ok() {
        let exist_holiday_list = response.unwrap();

        holiday_data_clone.retain(|item| {
            let is_exist = exist_holiday_list.iter().find(|exist_item| exist_item.date == item.date);
            if is_exist.is_some() {
                false
            } else {
                true
            }
        });


        model::holiday::batch_insert_holidays(holiday_data_clone);
    } else {
        println!("pull holiday http fail.");
    }

    Ok(())
}

