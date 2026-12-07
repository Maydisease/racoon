pub mod orm {
    pub enum FieldType {
        Integer,
        IntegerPrimary,
        TextNotNull,
        Int,
        Text,
    }

    impl ToString for FieldType {
        fn to_string(&self) -> String {
            match self {
                FieldType::Integer => "INTEGER".to_string(),
                FieldType::IntegerPrimary => "INTEGER PRIMARY KEY".to_string(),
                FieldType::TextNotNull => "TEXT NOT NULL".to_string(),
                FieldType::Int => "INT".to_string(),
                FieldType::Text => "TEXT".to_string(),
            }
        }
    }

    pub fn generate_create_table_sql(table_name: &str, columns: Vec<(&str, FieldType)>) -> String {
        let mut sql = format!("CREATE TABLE {} (\n", table_name);
        for (i, (column_name, column_type)) in columns.iter().enumerate() {
            sql += &format!("  {} {}", column_name, column_type.to_string());
            if i < columns.len() - 1 {
                sql += ",\n";
            } else {
                sql += "\n";
            }
        }
        sql += ")";
        sql
    }
}