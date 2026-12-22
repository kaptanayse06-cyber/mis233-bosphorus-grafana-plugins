import { DataSourcePlugin } from '@grafana/data';
import { BosphorusDataSource } from './datasource';
import { ConfigEditor } from './components/ConfigEditor';
import { QueryEditor } from './components/QueryEditor';
import { BosphorusDataSourceOptions, BosphorusQuery } from './types';

export const plugin = new DataSourcePlugin<
  BosphorusDataSource,
  BosphorusQuery,
  BosphorusDataSourceOptions
>(BosphorusDataSource)
  .setConfigEditor(ConfigEditor)
  .setQueryEditor(QueryEditor);
